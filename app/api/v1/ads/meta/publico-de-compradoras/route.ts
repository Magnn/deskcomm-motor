/**
 * POST — envia as compradoras da organização à conta de anúncios padrão como público personalizado
 * (`lib/plataformas-de-anuncio/meta/publico-de-compradoras.ts`). Sem corpo: organização da sessão, conta da conexão.
 * Só hash sai daqui; nada é gasto.
 */
import { randomUUID } from "node:crypto";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { appDoMetaAds } from "@/lib/plataformas-de-anuncio/meta/login";
import { linhasDoPublico, PublicoError, sincronizarPublicoDeCompradoras } from "@/lib/plataformas-de-anuncio/meta/publico-de-compradoras";
import { inspecionarToken } from "@/lib/plataformas-de-anuncio/meta/token";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaSemConexao } from "../_falha";

export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();

  const authz = await requireRole("admin", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const { org, user } = authz;

  const admin = createAdminClient();
  const credencial = await lerCredencialDeLeitura(admin, org.orgId, "meta_ads");
  if (!credencial.ok) return respostaSemConexao(credencial.motivo, { requestId });
  const { accessToken: token, contaPadrao } = credencial.credencial;
  if (!contaPadrao) {
    return fail("ads_sem_conta_padrao", "Escolha a conta de anúncios padrão em Configurações › Meta Ads.", 422, { requestId });
  }

  const app = await appDoMetaAds(org.orgId);
  if (!app) return fail("ads_nao_configurado", "O login de anúncios não está configurado nesta instalação.", 422, { requestId });
  const inspecao = await inspecionarToken({ appId: app.appId, appSecret: app.appSecret, token }).catch(() => null);
  if (!inspecao?.escopos.includes("ads_management")) {
    return fail(
      "ads_sem_permissao_de_gerenciar",
      "A conexão de anúncios só tem permissão de leitura. Reconecte em Configurações › Meta Ads e aceite a permissão de gerenciar anúncios.",
      422,
      { requestId },
    );
  }

  // Quem já pagou nesta organização: o livro de receita é a fonte, o contato dá telefone e e-mail.
  const { data: pagamentos, error } = await admin
    .from("revenue_ledger")
    .select("contact_id")
    .eq("organization_id", org.orgId)
    .eq("event_type", "charge")
    .not("contact_id", "is", null)
    .limit(50_000);
  if (error) return fail("internal_error", error.message, 500, { requestId });
  const ids = [...new Set((pagamentos ?? []).map((p) => (p as { contact_id: string }).contact_id))];
  const contatos: { telefone: string | null; email: string | null }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin
      .from("contacts")
      .select("phone_number, email_normalized")
      .eq("organization_id", org.orgId)
      .in("id", ids.slice(i, i + 200));
    for (const c of (data ?? []) as { phone_number: string | null; email_normalized: string | null }[]) {
      contatos.push({ telefone: c.phone_number, email: c.email_normalized });
    }
  }
  const linhas = linhasDoPublico(contatos);
  if (linhas.length === 0) return fail("sem_compradoras", "Ainda não há compradoras com telefone ou e-mail para enviar.", 422, { requestId });

  try {
    const r = await sincronizarPublicoDeCompradoras(token, contaPadrao, linhas);
    void audit({
      action: "ads.publico_de_compradoras_enviado",
      actorUserId: user.id,
      organizationId: org.orgId,
      resourceType: "ad_audience",
      resourceId: null,
      requestId,
      metadata: { platform: "meta_ads", conta_id: contaPadrao, publico_id: r.publicoId, criado: r.criado, enviadas: r.enviadas },
    });
    return ok({ publico_id: r.publicoId, criado: r.criado, enviadas: r.enviadas, conta_id: contaPadrao }, { requestId });
  } catch (err) {
    if (err instanceof PublicoError && err.faltamTermos) {
      return fail(
        "ads_termos_de_publico",
        `A conta de anúncios ${contaPadrao} ainda não aceitou os termos de público personalizado. Aceite no Gerenciador de Anúncios da Meta, em Públicos › Criar público personalizado, e tente de novo.`,
        422,
        { requestId },
      );
    }
    logger.error("[ads.publico] envio das compradoras falhou", {
      requestId,
      onde: err instanceof PublicoError ? err.onde : null,
      erro: err instanceof Error ? err.message.slice(0, 300) : String(err),
    });
    const detalhe = err instanceof PublicoError ? `: ${err.detalhe}` : "";
    return fail("ads_recusado", `A Meta recusou o público${detalhe}`, 422, { requestId });
  }
}
