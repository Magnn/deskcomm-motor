/**
 * O DESCADASTRO do e-mail de campanha — quem clicou em "descadastrar" no
 * rodapé (ou cujo provedor mandou o POST de um clique) não recebe mais
 * campanha por e-mail daquela organização.
 *
 * ═══ Onde fica a marca, e por que lá ═══
 *
 * `contacts.consent.email_marketing.unsubscribed_at`, ao lado da recusa de
 * marketing que já mora em `consent`. NÃO em `is_blocked`: aquela marca cala o
 * atendimento inteiro, e quem saiu da lista de e-mail não pediu para o
 * WhatsApp deixar de responder. NÃO na lista de exclusão da operação
 * (`campaign_suppressions`): aquela é decisão de quem opera; esta é do titular,
 * e é a LGPD que pede que valha.
 *
 * O veto é lido pela mesma função pura que decide os outros
 * (`motivoParaExcluir`), na preparação E antes de cada envio — e por isso não
 * é preciso mexer na fila aqui. Fechar já os pendentes é só para a tela da
 * campanha mostrar o desfecho sem esperar a rodada.
 *
 * Idempotente: descadastrar duas vezes mantém a PRIMEIRA data.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { audit } from "@/lib/audit";

import type { AlvoDoDescadastro } from "./email";

export type DesfechoDoDescadastro = "descadastrado" | "ja_estava" | "nao_encontrado";

export async function descadastrarEmail(
  admin: SupabaseClient,
  alvo: AlvoDoDescadastro,
  via: "pagina" | "um_clique",
  agora: Date = new Date(),
): Promise<DesfechoDoDescadastro> {
  const { data } = await admin
    .from("contacts")
    .select("id, consent")
    .eq("organization_id", alvo.organizationId)
    .eq("id", alvo.contactId)
    .maybeSingle();
  if (!data) return "nao_encontrado";

  const consent = objeto((data as { consent: unknown }).consent);
  const atual = objeto(consent.email_marketing);
  if (atual.unsubscribed_at) return "ja_estava";

  const { error } = await admin
    .from("contacts")
    .update({
      consent: {
        ...consent,
        email_marketing: { ...atual, unsubscribed_at: agora.toISOString(), via, campaign_id: alvo.campaignId },
      },
    })
    .eq("organization_id", alvo.organizationId)
    .eq("id", alvo.contactId);
  if (error) throw new Error(`descadastro: ${error.message}`);

  // Os pendentes das campanhas de e-mail desta pessoa saem da fila já.
  const { data: campanhas } = await admin
    .from("campaigns")
    .select("id")
    .eq("organization_id", alvo.organizationId)
    .eq("canal", "email");
  const ids = ((campanhas ?? []) as { id: string }[]).map((c) => c.id);
  if (ids.length > 0) {
    await admin
      .from("campaign_recipients")
      .update({
        status: "opted_out",
        eligibility_status: "excluded",
        exclusion_reason: "descadastrou_email",
        opted_out_at: agora.toISOString(),
      })
      .eq("organization_id", alvo.organizationId)
      .eq("contact_id", alvo.contactId)
      .in("campaign_id", ids)
      .in("status", ["pending", "queued"]);
  }

  void audit({
    action: "lgpd.consent_changed",
    organizationId: alvo.organizationId,
    resourceType: "contact",
    resourceId: alvo.contactId,
    requestId: `descadastro:${alvo.contactId}`,
    bypassedRls: true,
    metadata: { finalidade: "email_marketing", decisao: "descadastrou", via, campaign_id: alvo.campaignId },
  });
  return "descadastrado";
}

function objeto(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
