/**
 * O livro-razão dos envios de conversão — idempotência e superfície, na mesma
 * tabela e de propósito.
 *
 * ─── Por que uma linha por (lead, evento), e não um histórico ───────────────
 *
 * A tela precisa responder "quais vendas de anúncio não foram reportadas, e por
 * quê". Um histórico append-only responderia isso com um GROUP BY e cresceria
 * para sempre; o índice único `(organization_id, lead_id, event_name)` da 0204
 * faz a mesma pergunta virar um SELECT com WHERE. O que se perde é a sequência
 * de tentativas — e ela já vive no `event_log`, que é onde histórico mora.
 *
 * ─── Por que `sent` nunca é rebaixado ───────────────────────────────────────
 *
 * Uma venda reportada não "desreporta". Se o lead mudar de etapa de novo meses
 * depois, o handler passa por aqui outra vez; sem a guarda, o upsert trocaria
 * `sent` por `skipped` e a próxima passagem acharia que nunca foi enviado — e
 * mandaria a MESMA venda de novo. Contar a venda duas vezes é o pior desfecho
 * possível, porque a plataforma aceita, o otimizador age sobre o número errado
 * e nada na tela denuncia.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { logger } from "@/lib/logger";
import type { NomeDoEvento, PlataformaDeAnuncio } from "@/lib/plataformas-de-anuncio/types";

export type StatusDeEnvio = "sent" | "skipped" | "error";

export interface RegistroDeEnvio {
  organizationId: string;
  leadId: string;
  plataforma: PlataformaDeAnuncio;
  evento: NomeDoEvento;
  status: StatusDeEnvio;
  /** Slug estável. A tela traduz; o banco guarda o slug. */
  motivo: string | null;
  eventoId: string | null;
  valorCentavos?: number | null;
  moeda?: string | null;
  detalhe?: string | null;
}

/** Já foi reportada com sucesso? Guarda de idempotência, lida antes de tudo. */
export async function jaFoiEnviada(
  admin: SupabaseClient,
  organizationId: string,
  _leadId: string,
  evento: NomeDoEvento,
  eventoId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from("ad_conversion_dispatches")
    .select("status")
    .eq("organization_id", organizationId)
    .eq("event_name", evento)
    // Um negócio pode ter mais de uma compra reportada (a do produto e as avulsas): a pergunta é por ESTE evento.
    .eq("event_id", eventoId)
    // A referência da cobrança não muda quando o contato ganha outro negócio.
    // O mesmo evento já enviado em outro lead continua sendo a mesma compra.
    .eq("status", "sent")
    .limit(1)
    .maybeSingle();

  // Falha de leitura não prova que a compra ainda não foi enviada.
  if (error) throw new Error(`leitura do recibo de conversão falhou: ${error.message}`);

  return (data as { status?: string } | null)?.status === "sent";
}

/** Janela em que a mesma venda pode sair pelos dois caminhos (comprovante avulso e negócio ganho). */
export const JANELA_DA_MESMA_VENDA_MS = 24 * 3_600_000;

/**
 * A MESMA VENDA JÁ SAIU PELO OUTRO CAMINHO? 16/12/2026: a venda registrada pelo comprovante saía como compra avulsa
 * (`avulsa:<ref>:Purchase`) e, 30 min depois, o negócio virava ganho e saía de novo (`<negócio>:Purchase`), com outro
 * id — a Meta contava duas compras (2 de 61 vendas em 7 dias). Compara só com o OUTRO caminho: duas avulsas de mesmo
 * valor no mesmo dia são compras diferentes (Pix diferentes) e as duas vão.
 * 20/12/2026: comparar só o MESMO negócio não bastava — o comprovante entrava num negócio da cliente e o ganho vinha
 * noutro negócio dela (2 vendas em 30 h, R$ 65 e R$ 130, contadas duas vezes). A comparação é pela CLIENTE: todos os
 * negócios do mesmo contato.
 * shortcut: compara por cliente + valor + 24 h; se um dia a mesma cliente tiver duas vendas iguais por caminhos
 * diferentes no mesmo dia, a segunda não vai — ligar a venda ao recibo (related_event_id) resolve de vez.
 */
export async function mesmaVendaJaEnviada(
  admin: SupabaseClient,
  args: { organizationId: string; leadId: string; valorCentavos: number; caminho: "avulsa" | "negocio"; agora?: Date },
): Promise<boolean> {
  const desde = new Date((args.agora ?? new Date()).getTime() - JANELA_DA_MESMA_VENDA_MS).toISOString();
  const negocios = await negociosDaMesmaCliente(admin, args.organizationId, args.leadId);
  let consulta = admin
    .from("ad_conversion_dispatches")
    .select("event_id")
    .eq("organization_id", args.organizationId)
    .eq("event_name", "Purchase")
    .in("lead_id", negocios)
    .eq("value_cents", args.valorCentavos)
    .eq("status", "sent")
    .gte("created_at", desde);
  // A avulsa procura o envio do negócio ganho; o negócio ganho procura uma avulsa.
  consulta = args.caminho === "avulsa"
    ? consulta.in("event_id", negocios.map((id) => `${id}:Purchase`))
    : consulta.like("event_id", "avulsa:%");
  const { data, error } = await consulta.limit(1).maybeSingle();
  if (error) throw new Error(`leitura do recibo de conversão falhou: ${error.message}`);
  return data !== null;
}

/** Os negócios do mesmo contato (o próprio incluído). Sem contato, só o próprio. */
async function negociosDaMesmaCliente(admin: SupabaseClient, organizationId: string, leadId: string): Promise<string[]> {
  const { data: lead, error } = await admin
    .from("crm_leads").select("contact_id").eq("organization_id", organizationId).eq("id", leadId).maybeSingle();
  if (error) throw new Error(`leitura do negócio falhou: ${error.message}`);
  const contato = (lead as { contact_id?: string | null } | null)?.contact_id;
  if (!contato) return [leadId];
  const { data: irmaos, error: e2 } = await admin
    .from("crm_leads").select("id").eq("organization_id", organizationId).eq("contact_id", contato).limit(200);
  if (e2) throw new Error(`leitura dos negócios da cliente falhou: ${e2.message}`);
  const ids = new Set([leadId, ...((irmaos ?? []) as { id: string }[]).map((l) => l.id)]);
  return [...ids];
}

/**
 * Grava o desfecho. Falha aqui NÃO derruba o envio que já aconteceu — mas é
 * contada, porque um livro-razão que perde linha em silêncio deixa de servir
 * para as três coisas que ele existe para fazer.
 */
export async function registraEnvio(
  admin: SupabaseClient,
  registro: RegistroDeEnvio,
): Promise<void> {
  const { error } = await admin.from("ad_conversion_dispatches").upsert(
    {
      organization_id: registro.organizationId,
      lead_id: registro.leadId,
      platform: registro.plataforma,
      event_name: registro.evento,
      status: registro.status,
      reason: registro.motivo,
      event_id: registro.eventoId,
      value_cents: registro.valorCentavos ?? null,
      currency: registro.moeda ?? null,
      detail: registro.detalhe ?? null,
      attempted_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,lead_id,event_name,event_id" },
  );

  if (error) {
    logger.error("[conversoes.registro] falha ao gravar livro-razão", {
      organizationId: registro.organizationId,
      leadId: registro.leadId,
      status: registro.status,
      error: error.message,
    });
  }
}
