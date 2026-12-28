/**
 * Reportar a venda à plataforma que trouxe o lead.
 *
 * ─── Por que um handler de evento, e não uma chamada em `encerramento.ts` ───
 *
 * `lib/leads/` não muda uma linha por causa deste arquivo, e isso não é
 * elegância: é o invariante 1 da doutrina de restrição de canal. Uma chamada
 * dentro de `encerraDemanda` obrigaria a feature a saber que conversões existem,
 * a lidar com a falha delas no meio do fechamento, e a decidir se uma venda deve
 * ou não ser bloqueada porque a Meta está fora do ar. A resposta a essa última
 * pergunta é óbvia — não deve — e o jeito de garanti-la é o fechamento nem ficar
 * sabendo. Ele já emite o evento; alguém escuta.
 *
 * ─── AS DUAS PORTAS (e por que o `status` do payload é ignorado) ────────────
 *
 * Fechar um negócio tem dois caminhos nesta casa, e um handler plugado só no
 * primeiro perderia a maioria das vendas em silêncio:
 *
 *   1. `encerraDemanda` (botão Ganhar, e a capacidade da IA)  → `lead.won`
 *   2. arrastar o card no kanban (`/leads/[id]/move`)         → `lead.stage_changed`
 *   3. mover em lote (`/leads/bulk`)                          → `lead.stage_changed`
 *
 * Nos dois últimos quem escreve `status` é o trigger do banco, não a rota. E as
 * duas rotas NÃO são iguais no que publicam: `/move` re-seleciona a linha depois
 * do update e manda `status` no payload; o `/bulk` faz `.select("id")` e não
 * manda. Um handler que confiasse em `payload.status === "won"` funcionaria numa
 * porta e falharia calado na outra — o pior modo de falha possível, porque some
 * sem erro e só aparece meses depois como "o Meta não recebe minhas vendas".
 *
 * Por isso o payload é DICA e o banco é VERDADE: o handler re-lê `crm_leads`.
 * A leitura não custa nada a mais — `value_cents`, `currency`, `closed_at` e
 * `contact_id` teriam de vir de lá de qualquer forma.
 *
 * ─── Quando uma linha vai para o livro-razão ────────────────────────────────
 *
 * Quando há atribuição de anúncio — e, desde 30/11/2026, também na venda sem clique: ela vai ao pixel pela
 * identidade (`lerAtribuicao(..., { compra: true })`, `action_source: chat`). Só a venda de contato sem telefone
 * segue fora: `sem_atribuicao` volta no `HandlerResult` e o drain o persiste no `event_log` (invariante 4 —
 * não-aplicação é auditável, não invisível), sem encher a tabela de pendências.
 */
import type { EventHandler, EventRow, HandlerResult } from "@/lib/event-log/dispatcher";
import { lerCredencial } from "@/lib/plataformas-de-anuncio/credenciais";
import { transporteDe } from "@/lib/plataformas-de-anuncio/registry";
import type { ClienteDoClique, ConversaoOffline, NomeDoEvento } from "@/lib/plataformas-de-anuncio/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { esperarPelosDados, proximaConferenciaDosDados } from "./dados-do-cliente";
import { destinoDaConversaoMeta } from "./destino-de-mensageria";
import { lerAtribuicao } from "./leitura-da-atribuicao";
import { lerIdentidade } from "./identidade-do-cliente";
import { jaFoiEnviada, mesmaVendaJaEnviada, registraEnvio } from "./registro-de-envio";

const CONSUMER_KEY = "conversoes.venda";
const EVENTO: NomeDoEvento = "Purchase";

/** Backoff do transitório. O drain reagenda sem contar tentativa. */
const ESPERA_PADRAO_MS = 5 * 60 * 1000;

const ok = (status: HandlerResult["status"], detail?: string): HandlerResult => ({
  consumer_key: CONSUMER_KEY,
  status,
  detail,
});

async function handle(row: EventRow): Promise<HandlerResult> {
  if (!row.entity_id) return ok("skipped", "sem_entidade");

  const admin = createAdminClient();

  // ⚠️ Filtro de organização junto do id: o client é service-role e bypassa RLS.
  const { data, error } = await admin
    .from("crm_leads")
    .select("id, status, value_cents, currency, closed_at, contact_id")
    .eq("id", row.entity_id)
    .eq("organization_id", row.organization_id)
    .maybeSingle();

  if (error) {
    // Erro de leitura é transitório por natureza (rede/banco). Marcar `error`
    // aqui queimaria a tentativa de uma venda que ainda pode ser reportada.
    return {
      consumer_key: CONSUMER_KEY,
      status: "retry",
      retry_at: new Date(Date.now() + ESPERA_PADRAO_MS).toISOString(),
      detail: `leitura do lead falhou: ${error.message}`,
    };
  }
  if (!data) return ok("skipped", "lead_inexistente");

  const lead = data as {
    id: string;
    status: string;
    value_cents: number | null;
    currency: string | null;
    closed_at: string | null;
    contact_id: string | null;
  };

  // O filtro que faz `lead.stage_changed` valer a pena escutar: a grande maioria
  // das mudanças de etapa não é fechamento, e sai por aqui sem tocar no banco de
  // novo nem sujar o livro-razão.
  if (lead.status !== "won") return ok("skipped", "nao_e_ganho");

  if (await jaFoiEnviada(admin, row.organization_id, lead.id, EVENTO, `${lead.id}:${EVENTO}`)) {
    return ok("skipped", "ja_enviada");
  }
  // A mesma venda já saiu como compra avulsa (comprovante registrado minutos antes do ganho): não manda de novo.
  if (lead.value_cents && (await mesmaVendaJaEnviada(admin, { organizationId: row.organization_id, leadId: lead.id, valorCentavos: lead.value_cents, caminho: "negocio" }))) {
    return ok("skipped", "mesma_venda_ja_enviada");
  }

  const leitura = await lerAtribuicao(admin, row.organization_id, lead.contact_id, { compra: true });
  if (!leitura.temAtribuicao) return ok("skipped", leitura.motivo);

  const { plataforma, cliqueDeOrigem, telefone } = leitura.atribuicao;

  const registra = (
    status: "sent" | "skipped" | "error",
    motivo: string | null,
    detalhe?: string,
  ) =>
    registraEnvio(admin, {
      organizationId: row.organization_id,
      leadId: lead.id,
      plataforma,
      evento: EVENTO,
      status,
      motivo,
      eventoId: `${lead.id}:${EVENTO}`,
      valorCentavos: lead.value_cents,
      moeda: lead.currency,
      detalhe: detalhe ?? null,
    });

  const transporte = transporteDe(plataforma);
  if (!transporte) {
    // Plataforma do vocabulário declarada sem transporte no registro — o
    // desfecho CERTO, não um bug (invariante 4 da restrição de canal). Hoje
    // nenhuma cai aqui: `meta_ads` e `google_ads` têm transporte.
    await registra("skipped", "plataforma_sem_transporte");
    return ok("skipped", "plataforma_sem_transporte");
  }

  // `Purchase` exige valor E moeda na plataforma. `crm_leads.value_cents` é
  // nullable e nada obriga a preenchê-lo no fechamento (baseline.sql:1452), então
  // esta é a pendência MAIS COMUM — e a razão de a tela existir. Mandar `0` para
  // "resolver" seria aceito e ensinaria ao otimizador que a venda não vale nada.
  if (lead.value_cents === null || lead.value_cents <= 0) {
    await registra("skipped", "sem_valor");
    return ok("skipped", "sem_valor");
  }

  const credencial = await lerCredencial(admin, row.organization_id, plataforma);
  if (!credencial.ok) {
    await registra("skipped", credencial.motivo);
    return ok("skipped", credencial.motivo);
  }

  // ── O DESTINO DA META É O DO CANAL, NÃO O DA TELA ─────────────────────────────────────────────
  // A tela de Conversões continua sendo o INTERRUPTOR (ligado/desligado, código de teste). Mas a
  // conversão de mensageria só é aceita no conjunto de dados da própria conta do WhatsApp Business,
  // com o token do canal e declarando a conta — `destino-de-mensageria.ts` conta as três recusas
  // que ensinaram isso. Conversa que não passou por um canal oficial não tem destino: pendência com
  // nome próprio, em vez de uma recusa da plataforma que pareceria defeito do envio.
  let contaDoWhatsApp: string | null = null;
  let pixelDoSite = false;
  let fbc: string | null = null;
  let fbp: string | null = null;
  let cliente: ClienteDoClique | null = null;
  let credencialDoEnvio = credencial.credencial;
  if (plataforma === "meta_ads") {
    // Fora de número oficial, a venda vai para o pixel do site (`destinoDaConversaoMeta`).
    const destino = await destinoDaConversaoMeta(admin, row.organization_id, lead.contact_id as string, credencial.credencial, fetch, leitura.atribuicao.doSite, leitura.atribuicao.adId);
    if (!destino.ok) {
      if (destino.transitorio) {
        return { consumer_key: CONSUMER_KEY, status: "retry", retry_at: new Date(Date.now() + ESPERA_PADRAO_MS).toISOString(), detail: destino.detalhe };
      }
      await registra("skipped", destino.motivo, destino.detalhe);
      return ok("skipped", destino.motivo);
    }
    contaDoWhatsApp = destino.contaDoWhatsApp;
    pixelDoSite = destino.pixelDoSite;
    fbc = destino.fbc ?? null;
    fbp = destino.fbp ?? null;
    cliente = destino.cliente ?? null;
    credencialDoEnvio = destino.credencial;
  }

  const ocorridoEm = new Date(lead.closed_at ?? row.created_at ?? Date.now());
  const identidade = await lerIdentidade(admin, row.organization_id, lead.contact_id as string);
  // Sem e-mail, a compra espera a agente pedir os dados de quem pagou (`lib/conversoes/dados-do-cliente.ts`).
  const espera = esperarPelosDados(identidade, ocorridoEm);
  if (espera) {
    return { consumer_key: CONSUMER_KEY, status: "retry", retry_at: proximaConferenciaDosDados(espera).toISOString(), detail: "esperando os dados de quem pagou" };
  }

  const conversao: ConversaoOffline = {
    organizationId: row.organization_id,
    leadId: lead.id,
    evento: EVENTO,
    eventoId: `${lead.id}:${EVENTO}`,
    // `closed_at` é escrito pelo trigger junto com o `status`, então em won ele
    // existe. O fallback é para a linha antiga de um banco que fechou por outro
    // caminho — e cair em `created_at` do evento é melhor que em `now()`, que
    // fingiria que a venda é de hoje.
    ocorridoEm,
    cliqueDeOrigem,
    telefone,
    identidade,
    contaDoWhatsApp,
    pixelDoSite,
    fbc,
    fbp,
    cliente,
    // A coluna tem `DEFAULT 'BRL'` e um CHECK de ISO-4217; o fallback só cobre a
    // linha que teve a moeda apagada à mão.
    moeda: lead.currency ?? "BRL",
    valorCentavos: lead.value_cents,
  };

  const resultado = await transporte.enviar(credencialDoEnvio, conversao);

  if (resultado.tipo === "ok") {
    await registra("sent", null, resultado.detalhe);
    return ok("ok", `conversão reportada (${plataforma})`);
  }

  if (resultado.tipo === "transitorio") {
    // Nada no livro-razão: a tela mostra o que precisa de HUMANO, e isto ainda
    // pode se resolver sozinho. Registrar aqui produziria alarme para uma
    // instabilidade que some no próximo drain.
    return {
      consumer_key: CONSUMER_KEY,
      status: "retry",
      retry_at: new Date(Date.now() + (resultado.tentarEmMs ?? ESPERA_PADRAO_MS)).toISOString(),
      detail: resultado.detalhe,
    };
  }

  await registra("error", "recusado_pela_plataforma", resultado.detalhe);
  return ok("error", resultado.detalhe);
}

export const conversaoDeVendaHandler: EventHandler = {
  key: CONSUMER_KEY,
  // As duas portas. Ver o cabeçalho: `lead.stage_changed` cobre o arrasto no
  // kanban E o mover em lote, e o `status` do payload não é confiável em nenhum.
  events: ["lead.won", "lead.stage_changed"],
  handle,
};
