/**
 * Os públicos automáticos da conta de anúncios (`lib/plataformas-de-anuncio/meta/publicos-automaticos.ts`):
 *   GET   — o estado (atualização diária ligada?, último envio, último erro, quantas linhas cada público recebeu);
 *   POST  — envia agora os três públicos (compradoras, recompra, conversou sem comprar), trocando cada um por inteiro;
 *   PATCH — `{ automatico: boolean }` liga ou desliga o envio diário (cron `publicos-de-anuncio`).
 * Organização da sessão, conta padrão da conexão. Só hash sai daqui; nada é gasto.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { PublicoError } from "@/lib/plataformas-de-anuncio/meta/publico-de-compradoras";
import {
  credencialParaPublicos,
  enviarPublicosAutomaticos,
  gravarEstadoDosPublicos,
  lerEstadoDosPublicos,
} from "@/lib/plataformas-de-anuncio/meta/publicos-automaticos";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaSemConexao } from "../_falha";

export const dynamic = "force-dynamic";

async function estadoDa(orgId: string) {
  const { rows } = await getRequestPool().query<{ settings: unknown }>(`select settings from organizations where id = $1`, [orgId]);
  return lerEstadoDosPublicos(rows[0]?.settings ?? null);
}

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  return ok(await estadoDa(authz.org.orgId), { requestId });
}

const patchSchema = z.object({ automatico: z.boolean() }).strict();

export async function PATCH(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const { org, user } = authz;

  const corpo = patchSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Envie { automatico: true | false }.", 422, { requestId });

  await gravarEstadoDosPublicos(getRequestPool(), org.orgId, { automatico: corpo.data.automatico });
  void audit({
    action: "ads.publicos_automaticos_alterado",
    actorUserId: user.id,
    organizationId: org.orgId,
    resourceType: "ad_audience",
    resourceId: null,
    requestId,
    metadata: { platform: "meta_ads", automatico: corpo.data.automatico },
  });
  return ok(await estadoDa(org.orgId), { requestId });
}

export async function POST(): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();

  const authz = await requireRole("admin", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const { org, user } = authz;

  const credencial = await credencialParaPublicos(createAdminClient(), org.orgId);
  if (!credencial.ok) {
    if (credencial.semConexao) return respostaSemConexao(credencial.semConexao, { requestId });
    return fail(credencial.codigo, credencial.mensagem, 422, { requestId });
  }

  const pool = getRequestPool();
  try {
    const r = await enviarPublicosAutomaticos(pool, org.orgId, credencial);
    const enviadas = Object.fromEntries(r.publicos.map((p) => [p.chave, p.enviadas]));
    await gravarEstadoDosPublicos(pool, org.orgId, { ultimo_envio: new Date().toISOString(), ultimo_erro: null, enviadas });
    void audit({
      action: "ads.publico_de_compradoras_enviado",
      actorUserId: user.id,
      organizationId: org.orgId,
      resourceType: "ad_audience",
      resourceId: null,
      requestId,
      metadata: { platform: "meta_ads", conta_id: r.conta, publicos: r.publicos },
    });
    return ok({ conta_id: r.conta, publicos: r.publicos }, { requestId });
  } catch (err) {
    if (err instanceof PublicoError && err.faltamTermos) {
      return fail(
        "ads_termos_de_publico",
        `A conta de anúncios ${credencial.conta} ainda não aceitou os termos de público personalizado. Aceite no Gerenciador de Anúncios da Meta, em Públicos › Criar público personalizado, e tente de novo.`,
        422,
        { requestId },
      );
    }
    logger.error("[ads.publico] envio dos públicos falhou", {
      requestId,
      onde: err instanceof PublicoError ? err.onde : null,
      erro: err instanceof Error ? err.message.slice(0, 300) : String(err),
    });
    const detalhe = err instanceof PublicoError ? `: ${err.detalhe}` : "";
    return fail("ads_recusado", `A Meta recusou o público${detalhe}`, 422, { requestId });
  }
}
