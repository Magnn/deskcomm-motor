/**
 * O recorte virando linhas — a única peça do módulo de audiência que fala com o
 * banco.
 *
 * Fica separada de `audiencia.ts` (que é o filtro, puro) porque a prévia e o
 * snapshot chamam AS DUAS, e é o par que garante que os dois caminhos vejam o
 * mesmo recorte. Se um dia a prévia e o envio divergirem, a divergência estará
 * aqui, num arquivo só.
 *
 * `organization_id` entra em TODA consulta, explicitamente: o client admin
 * ignora RLS, e é ele que este módulo recebe (a prévia roda numa rota com papel
 * conferido; o snapshot roda no worker, que não tem usuário).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { CAMPANHAS_VIVAS, limiteDeSilencio, temRecorte, usaNegocio, type FiltroDeAudiencia } from "./audiencia";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import { lerTodasAsLinhas } from "@/lib/resultado/ler-todas-as-linhas";
import { buscaEmLotes } from "@/lib/supabase/em-lotes";
import { descadastrouEmail, POR_TELEFONE, recusouMarketing, type CandidatoDaAudiencia, type ModoDeEndereco } from "./elegibilidade";

/** Teto de ids que um filtro de negócio devolve antes de virar `in (...)`. */
const TETO_DE_IDS_DE_NEGOCIO = 20_000;

const COLUNAS_DO_CONTATO =
  "id, name, display_name, phone_number, social_identity, email, is_blocked, is_anonymized, consent, created_at";

/** O `db-max-rows` padrão do PostgREST: nenhum pedido devolve mais que isto. */
const PAGINA_DA_REST = 1000;

/** A ordem do recorte (chegada, depois id) — refeita quando a busca vem em lotes. */
function ordenarPorChegada(linhas: LinhaDeContato[]): LinhaDeContato[] {
  return [...linhas].sort((a, b) =>
    a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1,
  );
}

interface LinhaDeContato {
  id: string;
  name: string | null;
  display_name: string | null;
  phone_number: string | null;
  social_identity: string | null;
  email: string | null;
  is_blocked: boolean;
  is_anonymized: boolean;
  consent: unknown;
  created_at: string;
}

export async function buscarCandidatos(
  admin: SupabaseClient,
  entrada: { organizationId: string; filtro: FiltroDeAudiencia; agora: Date; modo?: ModoDeEndereco },
): Promise<CandidatoDaAudiencia[]> {
  const { organizationId, filtro, agora } = entrada;
  const modo = entrada.modo ?? POR_TELEFONE;

  // ─── Os contatos que têm negócio no recorte ───
  // Consulta separada, e não `join` embutido do PostgREST: o mesmo contato tem N
  // negócios, e o embed devolveria o contato N vezes — contagem de prévia
  // inflada, que é exatamente o número que o operador confere antes de apertar.
  //
  // PAGINADA: a REST entrega 1.000 linhas por pedido sem erro, e um funil de
  // milhares de negócios virava um público com os contatos dos primeiros mil.
  let idsPorNegocio: string[] | null = null;
  if (usaNegocio(filtro)) {
    let negocios: Array<{ contact_id: string }>;
    try {
      negocios = await lerTodasAsLinhas<{ contact_id: string }>((de, ate) => {
        let q = admin
          .from("crm_leads")
          .select("id, contact_id")
          .eq("organization_id", organizationId)
          .not("contact_id", "is", null);
        if (filtro.funis.length > 0) q = q.in("pipeline_id", filtro.funis);
        if (filtro.etapas.length > 0) q = q.in("stage_id", filtro.etapas);
        if (filtro.responsaveis.length > 0) q = q.in("owner_user_id", filtro.responsaveis);
        if (filtro.situacoes_do_negocio.length > 0) q = q.in("status", filtro.situacoes_do_negocio);
        return q.order("id", { ascending: true }).range(de, ate);
      });
    } catch (e) {
      throw new Error(`audiência: negócios — ${e instanceof Error ? e.message : String(e)}`);
    }
    idsPorNegocio = [...new Set(negocios.map((l) => l.contact_id))].slice(0, TETO_DE_IDS_DE_NEGOCIO);
    // Recorte de negócio que não achou ninguém é recorte vazio, não recorte
    // ausente: seguir sem o `in` devolveria a organização inteira.
    if (idsPorNegocio.length === 0) return [];
  }

  // A exclusão à mão é aplicada AQUI, e não num `not.in` na URL: são até 5.000
  // ids, e a lista inteira na requisição estoura o header. `classificarAudiencia`
  // também a aplica — esta é a que faz o `limite` contar só quem fica.
  const excluidos = new Set(filtro.excluir_contatos);

  const recorte = () => {
    let consulta = admin
      .from("contacts")
      .select(COLUNAS_DO_CONTATO)
      .eq("organization_id", organizationId)
      // Cadastro mesclado é fantasma: quem responde é o sobrevivente.
      .is("is_merged_into", null);
    // Canal por conversa: o público é quem JÁ falou com esta conta. Filtrar aqui, e
    // não depois, é o que faz o `limite` contar gente que pode receber — sem isto
    // um limite de 100 traria 100 contatos de WhatsApp e zero deste canal.
    if (modo.tipo === "conversa") consulta = consulta.like("social_identity", `${modo.prefixo}%`);
    // E-mail: o mesmo raciocínio — o limite tem de contar quem TEM caixa de entrada.
    if (modo.tipo === "email") consulta = consulta.not("email", "is", null);
    if (filtro.com_todas_tags.length > 0) consulta = consulta.contains("tags", filtro.com_todas_tags);
    if (filtro.com_alguma_tag.length > 0) consulta = consulta.overlaps("tags", filtro.com_alguma_tag);
    if (filtro.sem_tags.length > 0) {
      consulta = consulta.not("tags", "ov", `{${filtro.sem_tags.map(citar).join(",")}}`);
    }
    if (filtro.origens.length > 0) consulta = consulta.in("source", filtro.origens);
    if (filtro.sem_interacao_ha_dias !== null) {
      const limite = limiteDeSilencio(filtro.sem_interacao_ha_dias, agora).toISOString();
      // Quem nunca interagiu ENTRA no recorte de silêncio: `last_activity_at` nulo
      // é o silêncio mais longo que existe, e deixá-lo de fora tiraria justamente
      // a lista fria — que é o caso de uso principal da campanha.
      consulta = consulta.or(`last_activity_at.is.null,last_activity_at.lt.${limite}`);
    }
    if (filtro.com_interacao_ha_dias !== null) {
      consulta = consulta.gte(
        "last_activity_at",
        limiteDeSilencio(filtro.com_interacao_ha_dias, agora).toISOString(),
      );
    }
    if (filtro.cadastrado_de) consulta = consulta.gte("created_at", filtro.cadastrado_de);
    if (filtro.cadastrado_ate) consulta = consulta.lte("created_at", filtro.cadastrado_ate);
    return consulta;
  };

  // Sem recorte (só a lista de incluídos à mão) a consulta acima não tem
  // critério nenhum: rodá-la traria os primeiros contatos da organização inteira.
  let linhas: LinhaDeContato[] = [];
  if (temRecorte(filtro)) {
    if (idsPorNegocio) {
      // Em lotes: milhares de ids num `.in()` estouram o header (ver `em-lotes.ts`).
      const ids = idsPorNegocio.filter((id) => !excluidos.has(id));
      const { data, error } = await buscaEmLotes(ids, (lote) => recorte().in("id", lote));
      if (error) throw new Error(`audiência: contatos — ${error.message}`);
      linhas = ordenarPorChegada(data as LinhaDeContato[]).slice(0, filtro.limite);
    } else {
      // Página a página: o limite vai até 5.000 e a REST corta em 1.000.
      for (let de = 0; linhas.length < filtro.limite; de += PAGINA_DA_REST) {
        const { data, error } = await recorte()
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(de, de + PAGINA_DA_REST - 1);
        if (error) throw new Error(`audiência: contatos — ${error.message}`);
        const pagina = (data ?? []) as LinhaDeContato[];
        linhas.push(...pagina.filter((l) => !excluidos.has(l.id)));
        if (pagina.length < PAGINA_DA_REST) break;
      }
      linhas = linhas.slice(0, filtro.limite);
    }
  }

  // ─── Os incluídos à mão ───
  // Entram mesmo fora do recorte, e por isso vêm em consulta própria; os vetos
  // por pessoa continuam valendo para eles (incluir à mão não fura opt-out).
  const jaTem = new Set(linhas.map((l) => l.id));
  const faltam = filtro.incluir_contatos.filter((id) => !jaTem.has(id));
  if (faltam.length > 0) {
    const { data: extras, error: erroExtras } = await buscaEmLotes(faltam, (lote) =>
      admin
        .from("contacts")
        .select(COLUNAS_DO_CONTATO)
        .eq("organization_id", organizationId)
        .in("id", lote),
    );
    if (erroExtras) throw new Error(`audiência: incluídos — ${erroExtras.message}`);
    linhas.push(...(extras as LinhaDeContato[]));
  }

  return linhas.map((l) => ({
    contactId: l.id,
    nome: nomeDoContato(l),
    telefone: l.phone_number,
    identidadeSocial: l.social_identity,
    email: l.email,
    descadastrouEmail: descadastrouEmail(l.consent),
    bloqueado: l.is_blocked,
    anonimizado: l.is_anonymized,
    recusouMarketing: recusouMarketing(l.consent),
  }));
}


/**
 * Quem já está em campanha VIVA desta organização.
 *
 * Opcionalmente ignora uma campanha (a que está sendo preparada): sem isso, uma
 * preparação repetida excluiria como "já em campanha" os destinatários que ela
 * mesma gravou na tentativa anterior.
 */
export async function contatosJaEmCampanha(
  admin: SupabaseClient,
  organizationId: string,
  exceto?: string,
  /**
   * Só campanhas do MESMO canal comprometem a pessoa: um e-mail não disputa a
   * atenção de quem está numa campanha de WhatsApp, e vetar um pelo outro
   * tiraria do e-mail justamente a base ativa. Ausente = todos (o de antes).
   */
  canal?: string,
): Promise<Set<string>> {
  let vivas = admin
    .from("campaigns")
    .select("id")
    .eq("organization_id", organizationId)
    .in("status", CAMPANHAS_VIVAS);
  if (canal) vivas = vivas.eq("canal", canal);
  if (exceto) vivas = vivas.neq("id", exceto);
  const { data: campanhas, error } = await vivas;
  if (error) throw new Error(`audiência: campanhas vivas — ${error.message}`);
  const ids = (campanhas ?? []).map((c) => (c as { id: string }).id);
  if (ids.length === 0) return new Set();

  // Paginado: com mais de mil destinatários vivos, quem passasse da milésima
  // linha não contava como comprometido e entrava em duas campanhas ao mesmo tempo.
  let destinatarios: Array<{ contact_id: string }>;
  try {
    destinatarios = await lerTodasAsLinhas<{ contact_id: string }>((de, ate) =>
      admin
        .from("campaign_recipients")
        .select("id, contact_id")
        .eq("organization_id", organizationId)
        .in("campaign_id", ids)
        .order("id", { ascending: true })
        .range(de, ate),
    );
  } catch (e) {
    throw new Error(`audiência: comprometidos — ${e instanceof Error ? e.message : String(e)}`);
  }
  return new Set(destinatarios.map((r) => r.contact_id));
}

/** Aspas para o literal de array do Postgres — etiqueta com vírgula quebraria o `{a,b}`. */
function citar(valor: string): string {
  return `"${valor.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
