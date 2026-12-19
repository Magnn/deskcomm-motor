/**
 * /api/v1/cron/saude-da-operacao — de 5 em 5 minutos, a vigia da máquina de vender (`lib/operacao/saude`).
 *
 * Por organização em operação: IA parada (conversas sem resposta), número fora do ar ou sem receber, chave Pix
 * recusada pelos bancos. Avisa a MUDANÇA (abriu / voltou ao normal) por e-mail a quem administra e pelo WhatsApp da
 * equipe (`config_aviso_de_caso`), e deixa o registro na Central.
 *
 * Roda no `app`, chamada pelo `scheduler`, e não no worker: a pane que mais custou (IA muda) também acontece com o
 * worker parado, e a vigia não pode morrer junto com o que vigia.
 *
 * Auth: Bearer INTERNAL_CRON_SECRET|INTERNAL_SECRET, fail-closed. Audita só quando abriu ou fechou aviso.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { enviarEmail, enviarWhatsappDaEquipe } from "@/lib/escalacao/alerta-de-risco.producao";
import { logger } from "@/lib/logger";
import { medirSaude, organizacoesEmOperacao } from "@/lib/operacao/saude/medir";
import { rodarSaudeDaOperacao, QUARENTENA_DA_REABERTURA_MS, type AvisoDaOperacao } from "@/lib/operacao/saude/rodada";
import { PREFIXO_DO_TITULO } from "@/lib/operacao/saude/sinais";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const pool = getRequestPool();

  let resultado;
  try {
    resultado = await rodarSaudeDaOperacao({
      organizacoes: () => organizacoesEmOperacao(pool),
      medir: (org) => medirSaude(pool, org),
      async avisos(org) {
        const { rows } = await pool.query<{ id: string; title: string; status: AvisoDaOperacao["status"]; created_at: Date; resolved_at: Date | null }>(
          `select id, title, status, created_at, resolved_at
             from agent_inbox_items
            where organization_id = $1 and kind = 'other' and title like $2
              and (status <> 'resolved' or resolved_at > now() - make_interval(secs => $3))`,
          [org, `${PREFIXO_DO_TITULO}%`, QUARENTENA_DA_REABERTURA_MS / 1000],
        );
        return rows.map((r) => ({ id: r.id, titulo: r.title, status: r.status, abertoEm: r.created_at, resolvidoEm: r.resolved_at }));
      },
      async abrir(org, alerta) {
        await pool.query(
          `insert into agent_inbox_items (organization_id, kind, severity, title, body) values ($1, 'other', 'critical', $2, $3)`,
          [org, alerta.titulo, alerta.corpo],
        );
      },
      async fechar(org, id, nota) {
        await pool.query(
          `update agent_inbox_items
              set status = 'resolved', resolved_at = now(), body = coalesce(body, '') || E'\\n\\n' || $3
            where organization_id = $1 and id = $2 and status <> 'resolved'`,
          [org, id, nota],
        );
      },
      async avisarEquipe(org, assunto, corpo) {
        // Os dois canais são independentes: número banido não cala o e-mail, e-mail fora não cala o WhatsApp.
        const [email, whatsapp] = await Promise.allSettled([
          enviarEmail(admin, org, { assunto, corpo }),
          enviarWhatsappDaEquipe(admin, org, `${assunto}\n\n${corpo === assunto ? "" : corpo}`.trim()),
        ]);
        if (email.status === "rejected" || whatsapp.status === "rejected") {
          logger.warn("[cron.saude-da-operacao] aviso à equipe falhou em um canal", {
            org,
            email: email.status === "rejected" ? String(email.reason) : "ok",
            whatsapp: whatsapp.status === "rejected" ? String(whatsapp.reason) : whatsapp.value,
          });
        }
      },
      clock: () => new Date(),
      log: { warn: (msg, dados) => logger.warn(`[cron.saude-da-operacao] ${msg}`, dados) },
    });
  } catch (err) {
    logger.error("[cron.saude-da-operacao] rodada falhou", { requestId, erro: err instanceof Error ? err.message : String(err) });
    return fail("internal_error", "saúde da operação falhou", 500, { requestId });
  }

  if (resultado.abertos + resultado.fechados > 0) {
    void audit({ action: "cron.saude_da_operacao", requestId, bypassedRls: true, metadata: { ...resultado } });
  }
  return ok(resultado, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
