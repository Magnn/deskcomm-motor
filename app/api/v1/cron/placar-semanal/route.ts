/**
 * /api/v1/cron/placar-semanal — segunda de manhã, o placar da semana que acabou (`lib/operacao/placar`), contra a
 * média das 4 anteriores, por e-mail a quem administra, pelo WhatsApp da equipe e como aviso na Central.
 *
 * Mesmas organizações da saúde da operação (agente publicado e conversa nos últimos 7 dias). Um por organização por
 * semana: o título leva a semana, e se ele já existe na Central (aberto ou não) a rodada pula. Audita só quando mandou.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { enviarEmail, enviarWhatsappDaEquipe } from "@/lib/escalacao/alerta-de-risco.producao";
import { logger } from "@/lib/logger";
import { lerPlacar, textoDoPlacar } from "@/lib/operacao/placar/placar";
import { organizacoesEmOperacao } from "@/lib/operacao/saude/medir";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const pool = getRequestPool();
  let enviados = 0;
  try {
    for (const org of await organizacoesEmOperacao(pool)) {
      try {
        const fuso = await lerFusoDaOrganizacao(admin, org);
        const texto = textoDoPlacar(await lerPlacar(pool, org, fuso));
        if (!texto) continue;

        const { rows: existente } = await pool.query(
          `select 1 from agent_inbox_items where organization_id = $1 and kind = 'other' and title = $2 limit 1`,
          [org, texto.titulo],
        );
        if (existente.length > 0) continue;

        await pool.query(
          `insert into agent_inbox_items (organization_id, kind, severity, title, body) values ($1, 'other', 'info', $2, $3)`,
          [org, texto.titulo, texto.corpo],
        );
        await Promise.allSettled([
          enviarEmail(admin, org, { assunto: texto.titulo, corpo: texto.corpo }),
          enviarWhatsappDaEquipe(admin, org, `${texto.titulo}\n\n${texto.corpo}`),
        ]);
        enviados += 1;
      } catch (err) {
        logger.warn("[cron.placar-semanal] placar da organização falhou", { org, erro: err instanceof Error ? err.message : String(err) });
      }
    }
  } catch (err) {
    logger.error("[cron.placar-semanal] rodada falhou", { requestId, erro: err instanceof Error ? err.message : String(err) });
    return fail("internal_error", "placar semanal falhou", 500, { requestId });
  }

  if (enviados > 0) {
    void audit({ action: "cron.placar_semanal", requestId, bypassedRls: true, metadata: { enviados } });
  }
  return ok({ enviados }, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
