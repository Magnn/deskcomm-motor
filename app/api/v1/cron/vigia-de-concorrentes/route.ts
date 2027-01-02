/**
 * /api/v1/cron/vigia-de-concorrentes — toda segunda, lembra na Central de olhar os anúncios das marcas acompanhadas
 * (`lib/criativos/vigia.ts`). Só avisa quem tem marca na hora de olhar, e não repete enquanto o aviso anterior estiver
 * aberto: lembrete empilhado deixa de ser lido.
 * Auth: Bearer INTERNAL_CRON_SECRET|INTERNAL_SECRET. Audita só quando avisou.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { horaDeOlhar, lerVigia } from "@/lib/criativos/vigia";
import { logger } from "@/lib/logger";
import { lerTodasAsLinhas } from "@/lib/resultado/ler-todas-as-linhas";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TITULO = "Hora de olhar os anúncios dos concorrentes";

type Admin = ReturnType<typeof createAdminClient>;

async function avisar(admin: Admin, organizationId: string, agora: Date): Promise<boolean> {
  const marcas = (await lerVigia(admin, organizationId)).filter((m) => horaDeOlhar(m, agora));
  if (marcas.length === 0) return false;
  const { data: aberto, error } = await admin
    .from("agent_inbox_items")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("title", TITULO)
    .in("status", ["open", "ack"])
    .limit(1);
  if (error) throw new Error(error.message);
  if ((aberto ?? []).length > 0) return false;
  const { error: e2 } = await admin.from("agent_inbox_items").insert({
    organization_id: organizationId,
    kind: "other",
    severity: "info",
    title: TITULO,
    body: `${marcas.map((m) => `• ${m.nome}`).join("\n")}\n\nAbra Estúdio de criativos › Vigia de concorrentes, veja os anúncios de cada marca e diga quais continuam no ar.`,
  });
  if (e2) throw new Error(e2.message);
  return true;
}

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  const admin = createAdminClient();
  const agora = new Date();
  const total = { avisos: 0, falhas: 0 };
  try {
    const linhas = await lerTodasAsLinhas<{ organization_id: string }>((de, ate) =>
      admin.from("concorrentes").select("organization_id").order("id").range(de, ate),
    );
    for (const org of new Set(linhas.map((l) => l.organization_id))) {
      try {
        if (await avisar(admin, org, agora)) total.avisos += 1;
      } catch (e) {
        total.falhas += 1;
        logger.warn("[cron.vigia-de-concorrentes] organização não avisada", { organization_id: org, requestId, erro: e instanceof Error ? e.message : String(e) });
      }
    }
  } catch (e) {
    logger.error("[cron.vigia-de-concorrentes] rodada falhou", { requestId, erro: e instanceof Error ? e.message : String(e) });
    return fail("internal_error", "vigia de concorrentes falhou", 500, { requestId });
  }
  if (total.avisos > 0) void audit({ action: "cron.vigia_de_concorrentes", requestId, bypassedRls: true, metadata: total });
  return ok(total, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
