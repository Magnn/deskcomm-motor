/**
 * /api/v1/cron/publicos-de-anuncio — uma vez por dia, troca os públicos automáticos na conta de anúncios de cada
 * organização que ligou "Atualizar sozinho todo dia" (`settings.publicos_de_anuncio.automatico`). Ver
 * `lib/plataformas-de-anuncio/meta/publicos-automaticos.ts`.
 *
 * Falha de uma organização não para as outras: fica gravada em `ultimo_erro` (a tela mostra) e vai ao log.
 * Repetir a chamada no mesmo dia só troca a lista pela mesma. Audita só quando enviou.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { PublicoError } from "@/lib/plataformas-de-anuncio/meta/publico-de-compradoras";
import {
  credencialParaPublicos,
  enviarPublicosAutomaticos,
  gravarEstadoDosPublicos,
} from "@/lib/plataformas-de-anuncio/meta/publicos-automaticos";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const pool = getRequestPool();
  let enviadas = 0;
  let falhas = 0;
  try {
    const { rows: orgs } = await pool.query<{ id: string }>(
      `select id from organizations where (settings->'publicos_de_anuncio'->>'automatico')::boolean is true`,
    );
    for (const { id: org } of orgs) {
      try {
        const credencial = await credencialParaPublicos(admin, org);
        if (!credencial.ok) throw new Error(credencial.mensagem);
        const r = await enviarPublicosAutomaticos(pool, org, credencial);
        await gravarEstadoDosPublicos(pool, org, {
          ultimo_envio: new Date().toISOString(),
          ultimo_erro: null,
          enviadas: Object.fromEntries(r.publicos.map((p) => [p.chave, p.enviadas])),
        });
        // Lista vazia não troca nada na Meta: sem linha enviada não houve efeito a auditar.
        if (r.publicos.some((p) => p.enviadas > 0)) {
          void audit({
          action: "cron.publicos_de_anuncio",
          organizationId: org,
          resourceType: "ad_audience",
          resourceId: null,
          requestId,
          bypassedRls: true,
          metadata: { platform: "meta_ads", conta_id: r.conta, publicos: r.publicos },
          });
        }
        enviadas += 1;
      } catch (err) {
        falhas += 1;
        const erro = err instanceof PublicoError ? `A Meta recusou: ${err.detalhe}` : err instanceof Error ? err.message : String(err);
        logger.warn("[cron.publicos-de-anuncio] organização falhou", { requestId, org, erro: erro.slice(0, 300) });
        await gravarEstadoDosPublicos(pool, org, { ultimo_erro: erro.slice(0, 300) }).catch(() => undefined);
      }
    }
  } catch (err) {
    logger.error("[cron.publicos-de-anuncio] rodada falhou", { requestId, erro: err instanceof Error ? err.message : String(err) });
    return fail("internal_error", "públicos de anúncio falharam", 500, { requestId });
  }
  return ok({ organizacoes: enviadas, falhas }, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
