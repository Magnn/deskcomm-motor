/**
 * O QUE A PESSOA VÊ na área do cliente — tudo derivado do que o Desk já tem.
 * A área não é um segundo cadastro: ela mostra.
 *
 *   • compras    ← `revenue_ledger` (Cakto, Stripe e o pagamento registrado pela equipe);
 *   • leitura    ← as IMAGENS que a empresa mandou na conversa (as cartas tiradas);
 *   • materiais  ← os DOCUMENTOS, os ÁUDIOS mandados como arquivo e os VÍDEOS;
 *   • vitrine    ← `area_servicos`, marcando o que ela já comprou.
 *
 * O áudio de voz da agente (nota de voz da resposta) NÃO é material: é a fala
 * da conversa. Só entra o áudio enviado como arquivo (`metadata.audio_as_file`),
 * que é como os fluxos de entrega mandam um material em áudio.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { BUCKET_DAS_FOTOS } from "@/lib/catalogo/fotos";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import { caminhoDaCarta, pastaDaLeitura } from "@/lib/leitura/imagens";
import { slugDoProduto } from "@/lib/preco/pos-venda";

import { lerEtapas, linhaDoTempo, type EtapaNaLinhaDoTempo } from "./etapas";

const BUCKET = "whatsapp-media";
/** Os links dos arquivos valem 1 hora; a página os gera de novo a cada visita. */
const VALIDADE_DO_ARQUIVO_S = 3600;
const MAX_MIDIAS = 300;
/** As últimas falas da conversa de WhatsApp que a área mostra. */
const MAX_FALAS = 400;

/**
 * Regra pura: as falas da conversa que a área mostra, da mais antiga para a mais
 * nova. Texto entra como está; áudio entra pela transcrição (sem transcrição,
 * fica de fora — "[áudio]" solto não diz nada a quem lê).
 */
export function falasDaConversa(
  linhas: ReadonlyArray<{
    id: string;
    direction: string;
    type: string;
    body: string | null;
    media_derived_text: string | null;
    created_at: string;
    sent_via?: string | null;
  }>,
): FalaDaConversa[] {
  const falas: FalaDaConversa[] = [];
  for (const l of linhas) {
    const texto = (l.type === "audio" ? (l.media_derived_text ?? "") : (l.body ?? "")).trim();
    if (texto === "") continue;
    falas.push({
      id: l.id,
      de: l.direction === "inbound" ? "voce" : "empresa",
      texto: l.type === "audio" ? `🎤 ${texto}` : texto,
      quando: l.created_at,
      automatica: l.sent_via === "automation",
    });
  }
  falas.sort((a, b) => (a.quando < b.quando ? -1 : 1));
  // O mesmo texto, do mesmo lado, logo em seguida é reenvio (retentativa, envio
  // pelo número novo), não fala nova: quem relê vê uma vez só.
  return falas.filter((f, i) => {
    const antes = falas[i - 1];
    return !(
      antes &&
      antes.de === f.de &&
      antes.texto === f.texto &&
      new Date(f.quando).getTime() - new Date(antes.quando).getTime() < REENVIO_DENTRO_DE_MS
    );
  });
}

/** Até quanto tempo depois o mesmo texto repetido ainda conta como reenvio. */
const REENVIO_DENTRO_DE_MS = 6 * 3_600_000;

export interface MensagemComMidia {
  id: string;
  type: string;
  body: string | null;
  media_mime: string | null;
  media_storage_path: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export type ClasseDaMidia = "leitura" | "material";

/** Regra pura: o que desta mensagem (já saída da empresa, com arquivo) aparece na área, e onde. */
export function classificarMidia(m: Pick<MensagemComMidia, "type" | "media_storage_path" | "metadata">): ClasseDaMidia | null {
  if (!m.media_storage_path) return null;
  if (m.type === "image") return /(^|\/)leitura-[^/]+$/.test(m.media_storage_path) ? "leitura" : null;
  if (m.type === "document" || m.type === "video") return "material";
  // Áudio só é material quando foi mandado como ARQUIVO e não é a voz da agente: a resposta
  // falada da agente também pode sair como arquivo, e ela é fala da conversa, não entrega.
  // Medido em 15/10/2026: os dois "materiais" de uma compradora eram recados de voz da agente.
  if (m.type === "audio") return m.metadata?.audio_as_file === true && !m.metadata?.ai_actor_id ? "material" : null;
  return null;
}

export interface Compra {
  id: string;
  /** `null` = o pagamento veio sem nome de produto. */
  produto: string | null;
  valor_cents: number;
  currency: string;
  quando: string;
  estornada: boolean;
}

export interface ItemDaLeitura {
  id: string;
  url: string;
  quando: string;
}

export interface Material {
  id: string;
  tipo: "documento" | "audio" | "video";
  /** A legenda com que foi enviado; `null` = sem legenda (a tela mostra o tipo). */
  nome: string | null;
  quando: string;
}

export interface ServicoDaVitrine {
  id: string;
  nome: string;
  descricao: string | null;
  recebe: string | null;
  preco_cents: number;
  currency: string;
  destaque: boolean;
  ja_comprado: boolean;
  /** Quantas pessoas diferentes pagaram por ele nos últimos 30 dias (`quantasFizeram`). `null` = abaixo do mínimo. */
  feitos_no_mes: number | null;
}

/** Abaixo disto o número não aparece: "3 pessoas fizeram" afasta mais do que aproxima. */
export const MINIMO_PARA_MOSTRAR_QUANTAS = 10;

/**
 * PROVA SOCIAL DE VERDADE: quantas pessoas DIFERENTES pagaram por cada serviço nos últimos 30 dias, pelo livro de
 * receita (nunca inventado). A compra se liga ao serviço pelo nome, como a vitrine faz. Pura.
 */
export function quantasFizeram(
  pagamentos: ReadonlyArray<{ contact_id: string | null; produto: string | null }>,
  servicos: ReadonlyArray<{ id: string; nome: string }>,
): Map<string, number> {
  const porSlug = new Map(servicos.map((s) => [slugDoProduto(s.nome), s.id] as const));
  const pessoas = new Map<string, Set<string>>();
  for (const p of pagamentos) {
    if (!p.contact_id || !p.produto) continue;
    const id = chavesDoProduto(p.produto).map((k) => porSlug.get(k)).find(Boolean);
    if (!id) continue;
    (pessoas.get(id) ?? pessoas.set(id, new Set()).get(id)!).add(p.contact_id);
  }
  return new Map([...pessoas].map(([id, s]) => [id, s.size] as const));
}

export interface EntradaDoDiario {
  id: string;
  texto: string;
  quando: string;
}

export interface FalaDaConversa {
  id: string;
  /** Quem falou: a pessoa ou a empresa. */
  de: "voce" | "empresa";
  texto: string;
  quando: string;
  /** Saiu de campanha ou automação, não de quem atende. */
  automatica?: boolean;
}

/**
 * O que é cobrança ou insistência, e não cuidado: a régua de retomada sai como fala da própria agente
 * (`sent_via = ai`), então a origem não basta — o texto decide.
 */
const FALA_DE_COBRANCA =
  /\b(pix|pagamento|pagar|pague|paga|pagou|pago|acerto|cobran\w*|boleto|cart[aã]o|link|valor|comprovante|transfer\w*|dep[oó]sito|parcel\w*|desconto|pre[cç]o|reais|investimento|oferta|promo\w*|vaga)\b|r\$|cair no sistema|parar? de te procurar|que eu pare|ainda tem interesse|quer continuar|https?:\/\/|br\.gov\.bcb|\d{12,}|atendente|na fila|ou n[aã]o\?|bugad/i;

/**
 * O que é bastidor de entrega, e não recado: "Agora vou te enviar os bônus!!", "segue o PDF", "já te
 * mando o áudio", "salva meu contato pra receber as fotos", "me manda o print". Na conversa faz sentido; solto na área, como a primeira coisa que a pessoa lê, soa
 * como mensagem perdida (medido em 19/10/2026 na área do dono). Na dúvida, sem recado é melhor que
 * bastidor.
 */
const FALA_DE_BASTIDOR =
  /\b(b[oôó]nus|pdf|arquivo|anexo|baixar|download|material|link|v[ií]deo|[aá]udio|fotos?|print)\b|vou te (enviar|mandar|passar)|j[aá] te (envio|mando|passo)|te (envio|mando) (agora|j[aá]|aqui)|acabei de (te )?(enviar|mandar)|segue[m]? (o|a|os|as|seu|sua)\b|salv[ae]r? (o |a )?meu (contato|n[uú]mero)|aqui est[aá] (o|a|seu|sua)\b/i;

/** Curto demais para ser recado ("Oi", "Tudo bem?", "Já já te respondo"). */
const RECADO_MINIMO = 40;

/**
 * Bolha que continua a anterior ("Se sim, me manda…", "E aí…"): a agente fala em várias bolhas, e uma
 * solta no meio do raciocínio não se lê sozinha.
 */
const COMECA_NO_MEIO = /^(se sim|se n[aã]o|e |mas |ent[aã]o |ou |porque |pois |a[ií],? )/i;

/** Bolha que começa em minúscula é continuação: a agente abre o recado com maiúscula. */
const COMECA_EM_MINUSCULA = /^[a-zà-ú]/;

/** Recado de semanas atrás soa velho: só os recentes. */
const RECADO_VALE_DIAS = 14;

/**
 * Regra pura: o RECADO da empresa que a aba Hoje mostra — a fala mais recente de quem atende que é de
 * cuidado, nunca uma cobrança, uma retomada ("prefere que eu pare de te procurar?") ou um disparo de
 * campanha. Medido em 18/10/2026: a "última mensagem" da área de um contato era a régua de cobrança de
 * 11/10, e é a primeira coisa que a pessoa lê ao entrar.
 */
export function recadoDaEmpresa(falas: readonly FalaDaConversa[], agora: Date = new Date()): FalaDaConversa | null {
  const desde = agora.getTime() - RECADO_VALE_DIAS * 86_400_000;
  for (let i = falas.length - 1; i >= 0; i--) {
    const f = falas[i]!;
    if (new Date(f.quando).getTime() < desde) break;
    if (f.de !== "empresa" || f.automatica) continue;
    if (f.texto.startsWith("🎤")) continue;
    if (f.texto.length < RECADO_MINIMO || FALA_DE_COBRANCA.test(f.texto) || FALA_DE_BASTIDOR.test(f.texto)) continue;
    if (COMECA_NO_MEIO.test(f.texto) || COMECA_EM_MINUSCULA.test(f.texto)) continue;
    return f;
  }
  return null;
}

export interface MensagemDaArea {
  id: string;
  autor: "cliente" | "equipe";
  texto: string;
  quando: string;
}

/**
 * As chaves pelas quais uma compra se liga a um serviço: o nome inteiro e, quando
 * o checkout prefixa uma categoria ("Trabalho Espiritual: Abertura do Coração"),
 * também o que vem depois dos dois-pontos. Medido em 17/10/2026: 33 das 41
 * compras da Abertura do Coração vieram com o prefixo.
 */
export function chavesDoProduto(produto: string): string[] {
  const inteiro = slugDoProduto(produto);
  const i = produto.indexOf(":");
  const depois = i >= 0 ? slugDoProduto(produto.slice(i + 1)) : "";
  return depois && depois !== inteiro ? [inteiro, depois] : [inteiro];
}

/** Um trabalho comprado que tem etapas: a linha do tempo dele para esta pessoa. */
export interface TrabalhoComEtapas {
  servicoId: string;
  nome: string;
  etapas: EtapaNaLinhaDoTempo[];
  /**
   * Quantas etapas estão liberadas (as primeiras), ou `null` = todas. Quem pagou só a ENTRADA recebe a primeira etapa;
   * as outras chegam com o restante (decisão do dono, 30/11/2026). As bloqueadas vão sem a orientação.
   */
  liberadas: number | null;
}

/**
 * Regra pura: os trabalhos comprados (não devolvidos) cujo serviço tem etapas,
 * do mais recente para o mais antigo, um por serviço. A compra se liga ao
 * serviço pelo NOME do produto pago, como na vitrine — inclusive serviço que
 * não está mais à venda (as etapas continuam valendo para quem já comprou).
 */
export function trabalhosComEtapas(
  compras: readonly Compra[],
  servicos: ReadonlyArray<{ id: string; nome: string; etapas: unknown }>,
  feitas: ReadonlyArray<{ servico_id: string; indice: number; feita_em: string }>,
  /** O restante em aberto (`restanteDaCliente`): vale para o trabalho mais recente. */
  restanteCents: number | null = null,
): TrabalhoComEtapas[] {
  const porSlug = new Map<string, { id: string; nome: string; etapas: unknown }>();
  for (const sv of servicos) if (!porSlug.has(slugDoProduto(sv.nome))) porSlug.set(slugDoProduto(sv.nome), sv);
  const vistos = new Set<string>();
  const saida: TrabalhoComEtapas[] = [];
  for (const c of [...compras].sort((a, b) => (a.quando < b.quando ? 1 : -1))) {
    if (c.estornada || !c.produto) continue;
    const sv = chavesDoProduto(c.produto).map((k) => porSlug.get(k)).find(Boolean);
    if (!sv || vistos.has(sv.id)) continue;
    const etapas = lerEtapas(sv.etapas);
    if (etapas.length === 0) continue;
    vistos.add(sv.id);
    const marcadas = new Map(feitas.filter((f) => f.servico_id === sv.id).map((f) => [f.indice, f.feita_em] as const));
    const liberadas = saida.length === 0 && restanteCents !== null ? 1 : null;
    const linha = linhaDoTempo(etapas, marcadas).map((e) => (liberadas !== null && e.indice >= liberadas ? { ...e, orientacao: undefined } : e));
    saida.push({ servicoId: sv.id, nome: sv.nome, etapas: linha, liberadas });
  }
  return saida;
}

export interface DadosDaArea {
  contato: { nome: string; primeiroNome: string; email: string | null; nascimento: string | null };
  /** A conversa de WhatsApp com a empresa, só para ler: é onde a entrega em texto aconteceu. */
  conversa: FalaDaConversa[];
  /** O "Fale com a gente" de dentro da área. */
  mensagens: MensagemDaArea[];
  diario: EntradaDoDiario[];
  compras: Compra[];
  leitura: Array<{ dia: string; itens: ItemDaLeitura[] }>;
  materiais: Material[];
  servicos: ServicoDaVitrine[];
  /** Os trabalhos comprados com etapas, para a linha do tempo. */
  trabalhos: TrabalhoComEtapas[];
}

/** O nome que aparece no "Olá": o primeiro nome de verdade, ou nada (emoji e "." não são nome). */
export function primeiroNome(nome: string | null | undefined): string {
  const limpo = (nome ?? "").replace(/[^\p{L}\s'-]/gu, " ").trim();
  const primeiro = limpo.split(/\s+/)[0] ?? "";
  if (primeiro.length < 2) return "";
  return primeiro.charAt(0).toLocaleUpperCase("pt-BR") + primeiro.slice(1).toLocaleLowerCase("pt-BR");
}

/** "2026-10-14T…" → "2026-10-14", no fuso da organização. */
export function diaNoFuso(iso: string, fuso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
}

export function agruparLeituraPorDia(itens: ItemDaLeitura[], fuso: string): Array<{ dia: string; itens: ItemDaLeitura[] }> {
  const porDia = new Map<string, ItemDaLeitura[]>();
  for (const i of itens) {
    const dia = diaNoFuso(i.quando, fuso);
    porDia.set(dia, [...(porDia.get(dia) ?? []), i]);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([dia, lista]) => ({ dia, itens: lista.sort((x, y) => (x.quando < y.quando ? -1 : 1)) }));
}

/**
 * O mesmo material mandado duas vezes (mesmo tipo e mesma legenda, com menos de uma hora entre
 * eles) aparece uma vez só — a repetição foi do envio, não do que a pessoa recebeu.
 */
export function semRepeticao(materiais: Material[]): Material[] {
  const vistos = new Map<string, number>();
  const saida: Material[] = [];
  for (const m of [...materiais].sort((a, b) => (a.quando < b.quando ? 1 : -1))) {
    const chave = `${m.tipo}|${m.nome ?? ""}`;
    const t = new Date(m.quando).getTime();
    const anterior = vistos.get(chave);
    if (m.nome !== null && anterior !== undefined && Math.abs(anterior - t) < 3_600_000) continue;
    vistos.set(chave, t);
    saida.push(m);
  }
  return saida;
}

export function nomeDoMaterial(m: Pick<MensagemComMidia, "body" | "media_storage_path">): string | null {
  const legenda = (m.body ?? "").replace(/\s+/g, " ").trim();
  if (legenda !== "") return legenda.slice(0, 80);
  // Sem legenda, o nome do arquivo ("Bonus_02_15_Tiragens_Prontas.pdf" → "Bonus 02 15 Tiragens Prontas"):
  // três PDFs chamados "Material em PDF" não dizem qual é qual.
  const arquivo = (m.media_storage_path ?? "").split("/").pop() ?? "";
  const nome = arquivo
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // "Bonus 02 15 Tiragens Prontas" → "Bônus: 15 Tiragens Prontas" — o número de ordem do arquivo não diz nada a ela.
    .replace(/^b[oô]nus\s*\d{1,2}\s+/i, "Bônus: ");
  // Nome de código ("60ade05d-a095-….bin", o arquivo guardado pelo id) não é nome: tem letra, mas só de a a f.
  const codigo = /^[0-9a-f ]+$/i.test(nome) && nome.replace(/ /g, "").length >= 8;
  return nome.length >= 3 && /[a-zà-ú]/i.test(nome) && !codigo ? nome.slice(0, 80) : null;
}

export async function carregarDadosDaArea(
  admin: SupabaseClient,
  org: { id: string; fuso: string },
  contactId: string,
  restanteCents: number | null = null,
): Promise<DadosDaArea> {
  const [contatoR, comprasR, midiasR, servicosR, diarioR, conversaR, mensagensR, comEtapasR, feitasR, doMesR] = await Promise.all([
    admin
      .from("contacts")
      .select("name, display_name, email, birthdate")
      .eq("id", contactId)
      .eq("organization_id", org.id)
      .maybeSingle(),
    admin
      .from("revenue_ledger")
      .select("id, event_type, amount_cents, currency, occurred_at, metadata, related_event_id")
      .eq("organization_id", org.id)
      .eq("contact_id", contactId)
      .order("occurred_at", { ascending: false })
      .limit(100),
    admin
      .from("messages")
      .select("id, type, body, media_mime, media_storage_path, metadata, created_at")
      .eq("organization_id", org.id)
      .eq("contact_id", contactId)
      .eq("direction", "outbound")
      .not("media_storage_path", "is", null)
      .order("created_at", { ascending: false })
      .limit(MAX_MIDIAS),
    admin
      .from("area_servicos")
      .select("id, nome, descricao, recebe, preco_cents, currency, destaque")
      .eq("organization_id", org.id)
      .eq("ativo", true)
      .order("posicao", { ascending: true })
      .limit(40),
    admin
      .from("area_diario")
      .select("id, texto, created_at")
      .eq("organization_id", org.id)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: false })
      .limit(10),
    admin
      .from("messages")
      .select("id, direction, type, body, media_derived_text, created_at, sent_via")
      .eq("organization_id", org.id)
      .eq("contact_id", contactId)
      .in("type", ["text", "audio"])
      .order("created_at", { ascending: false })
      .limit(MAX_FALAS),
    admin
      .from("area_mensagens")
      .select("id, autor, texto, created_at")
      .eq("organization_id", org.id)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: true })
      .limit(200),
    // Todos os serviços, também os fora da vitrine: as etapas valem para quem já comprou.
    admin.from("area_servicos").select("id, nome, etapas").eq("organization_id", org.id).limit(100),
    admin
      .from("area_etapas_feitas")
      .select("servico_id, indice, feita_em")
      .eq("organization_id", org.id)
      .eq("contact_id", contactId)
      .limit(400),
    // As vendas da organização no mês, para o "N pessoas fizeram este mês" da vitrine.
    admin
      .from("revenue_ledger")
      .select("contact_id, metadata")
      .eq("organization_id", org.id)
      .eq("event_type", "charge")
      .gte("occurred_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
      .limit(5000),
  ]);

  const contato = contatoR.data as {
    name: string | null;
    display_name: string | null;
    email: string | null;
    birthdate: string | null;
  } | null;
  const nome = nomeDoContato(contato) ?? "";

  const lancamentos = (comprasR.data ?? []) as Array<{
    id: string;
    event_type: string;
    amount_cents: number;
    currency: string | null;
    occurred_at: string;
    metadata: Record<string, unknown> | null;
    related_event_id: string | null;
  }>;
  const estornados = new Set(
    lancamentos
      .filter((l) => (l.event_type === "refund" || l.event_type === "chargeback") && l.related_event_id)
      .map((l) => l.related_event_id as string),
  );
  const ajustes = new Map<string, number>();
  for (const l of lancamentos) {
    if (l.event_type === "adjustment" && l.related_event_id) {
      ajustes.set(l.related_event_id, (ajustes.get(l.related_event_id) ?? 0) + l.amount_cents);
    }
  }
  const compras: Compra[] = lancamentos
    // O lançamento anulado por ajuste (ex.: o mesmo comprovante registrado duas vezes) não é compra.
    .filter((l) => l.event_type === "charge" && l.amount_cents + (ajustes.get(l.id) ?? 0) > 0)
    .map((l) => ({
      id: l.id,
      produto: typeof l.metadata?.produto === "string" && l.metadata.produto.trim() !== "" ? l.metadata.produto.trim() : null,
      valor_cents: l.amount_cents,
      currency: l.currency ?? "BRL",
      quando: l.occurred_at,
      estornada: estornados.has(l.id),
    }));

  const midias = (midiasR.data ?? []) as MensagemComMidia[];
  const imagens = midias.filter((m) => classificarMidia(m) === "leitura");
  const assinadas = imagens.length
    ? await admin.storage.from(BUCKET).createSignedUrls(
        imagens.map((m) => m.media_storage_path as string),
        VALIDADE_DO_ARQUIVO_S,
      )
    : { data: [] as Array<{ signedUrl: string | null }> };
  const leituraItens: ItemDaLeitura[] = [];
  imagens.forEach((m, i) => {
    const url = assinadas.data?.[i]?.signedUrl;
    if (url) leituraItens.push({ id: m.id, url, quando: m.created_at });
  });

  const materiais: Material[] = semRepeticao(
    midias
      .filter((m) => classificarMidia(m) === "material")
      .map((m) => {
        const tipo: Material["tipo"] = m.type === "document" ? "documento" : m.type === "audio" ? "audio" : "video";
        return { id: m.id, tipo, nome: nomeDoMaterial(m), quando: m.created_at };
      }),
  );

  const comprados = new Set(compras.filter((c) => !c.estornada && c.produto).flatMap((c) => chavesDoProduto(c.produto as string)));
  const servicosBrutos = (servicosR.data ?? []) as Array<Omit<ServicoDaVitrine, "ja_comprado" | "feitos_no_mes">>;
  const doMes = quantasFizeram(
    ((doMesR.data ?? []) as Array<{ contact_id: string | null; metadata: Record<string, unknown> | null }>).map((l) => ({
      contact_id: l.contact_id,
      produto: typeof l.metadata?.produto === "string" ? l.metadata.produto : null,
    })),
    servicosBrutos,
  );
  const servicos: ServicoDaVitrine[] = servicosBrutos.map((s) => {
    const n = doMes.get(s.id) ?? 0;
    return { ...s, ja_comprado: comprados.has(slugDoProduto(s.nome)), feitos_no_mes: n >= MINIMO_PARA_MOSTRAR_QUANTAS ? n : null };
  });

  const conversa = falasDaConversa(
    (conversaR.data ?? []) as Array<{
      id: string;
      direction: string;
      type: string;
      body: string | null;
      media_derived_text: string | null;
      created_at: string;
      sent_via: string | null;
    }>,
  );
  const mensagens = ((mensagensR.data ?? []) as Array<{ id: string; autor: "cliente" | "equipe"; texto: string; created_at: string }>).map(
    (m) => ({ id: m.id, autor: m.autor, texto: m.texto, quando: m.created_at }),
  );

  const trabalhos = trabalhosComEtapas(
    compras,
    (comEtapasR.data ?? []) as Array<{ id: string; nome: string; etapas: unknown }>,
    (feitasR.data ?? []) as Array<{ servico_id: string; indice: number; feita_em: string }>,
    restanteCents,
  );

  return {
    trabalhos,
    contato: { nome, primeiroNome: primeiroNome(nome), email: contato?.email ?? null, nascimento: contato?.birthdate ?? null },
    conversa,
    mensagens,
    diario: ((diarioR.data ?? []) as Array<{ id: string; texto: string; created_at: string }>).map((d) => ({
      id: d.id,
      texto: d.texto,
      quando: d.created_at,
    })),
    compras,
    leitura: agruparLeituraPorDia(leituraItens, org.fuso),
    materiais,
    servicos,
  };
}

/** O arquivo de UM material, só se a mensagem for mesmo desta pessoa e for material. */
export async function linkDoMaterial(
  admin: SupabaseClient,
  orgId: string,
  contactId: string,
  messageId: string,
): Promise<string | null> {
  const { data } = await admin
    .from("messages")
    .select("id, type, media_storage_path, metadata")
    .eq("id", messageId)
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("direction", "outbound")
    .maybeSingle();
  const m = data as Pick<MensagemComMidia, "type" | "media_storage_path" | "metadata"> | null;
  if (!m || classificarMidia(m) !== "material") return null;
  const { data: assinado } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(m.media_storage_path as string, VALIDADE_DO_ARQUIVO_S);
  return assinado?.signedUrl ?? null;
}

/**
 * As cartas do baralho que existem, com a versão do arquivo de cada uma (`id → versão`), numa listagem só do Storage.
 * A versão vai no endereço da carta (`enderecoDaCarta`): o navegador guarda a carta, e trocar o baralho (mesmos nomes,
 * `lib/leitura/imagens.ts`) muda o endereço junto. Carta sem arquivo fica de fora — o cartão volta ao desenho.
 */
export async function versoesDasCartas(admin: SupabaseClient, orgId: string): Promise<Map<number, string>> {
  const { data } = await admin.storage.from(BUCKET_DAS_FOTOS).list(`${pastaDaLeitura(orgId)}/cartas`, { limit: 1000 });
  return versoesDaListagem(data ?? []);
}

/** Pura: `NN.jpg` → id; a versão é o eTag do arquivo (sem aspas) ou, sem ele, a data em que mudou. */
export function versoesDaListagem(
  arquivos: ReadonlyArray<{ name: string; updated_at?: string | null; metadata?: Record<string, unknown> | null }>,
): Map<number, string> {
  const versoes = new Map<number, string>();
  for (const a of arquivos) {
    const nome = /^(\d{1,3})\.jpg$/.exec(a.name);
    const etag = typeof a.metadata?.eTag === "string" ? a.metadata.eTag.replace(/"/g, "") : "";
    const versao = (etag || a.updated_at || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
    if (nome && versao) versoes.set(Number(nome[1]), versao);
  }
  return versoes;
}

/**
 * O endereço da carta na página: a rota da área que a entrega leve e guardável (`app/c/[org]/carta/[numero]`). O link
 * assinado do Storage mudava a cada visita, e o navegador baixava de novo 120–180 KB por carta toda vez.
 * `caminhoDaArea` é o caminho público da área (`caminhoPublicoDaArea`): o mesmo em toda tela, para a mesma carta
 * ser baixada uma vez só.
 */
export function enderecoDaCarta(caminhoDaArea: string, cartaId: number, versao: string): string {
  return `${caminhoDaArea}/carta/${cartaId}?v=${versao}`;
}

/** As cartas pedidas que existem, já com o endereço guardável: `id → endereço`. */
export function enderecosDasCartas(
  caminhoDaArea: string,
  versoes: ReadonlyMap<number, string>,
  ids: readonly number[],
): Record<number, string> {
  const enderecos: Record<number, string> = {};
  for (const id of ids) {
    const versao = versoes.get(id);
    if (versao) enderecos[id] = enderecoDaCarta(caminhoDaArea, id, versao);
  }
  return enderecos;
}

/**
 * O link assinado da foto de uma carta (`catalog-photos/<org>/leitura/cartas/NN.jpg`), para quem a busca NO
 * SERVIDOR (a imagem de compartilhar, `carta-de-hoje`). A página usa `enderecoDaCarta`.
 */
export async function fotoDaCarta(admin: SupabaseClient, orgId: string, cartaId: number): Promise<string | null> {
  const { data } = await admin.storage.from(BUCKET_DAS_FOTOS).createSignedUrl(caminhoDaCarta(orgId, cartaId), VALIDADE_DO_ARQUIVO_S);
  return data?.signedUrl ?? null;
}
