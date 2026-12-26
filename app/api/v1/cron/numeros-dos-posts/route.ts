/**
 * /api/v1/cron/numeros-dos-posts — todo dia de manhã, os números de cada post do Instagram das contas conectadas
 * (`lib/publicacoes/numeros.ts`). Na segunda, a lição da semana vira aviso na Central da organização, um por conta.
 *
 * Vale para toda organização com Instagram conectado, com ou sem agente de IA: a lição é conta, não modelo.
 * Auth: Bearer INTERNAL_CRON_SECRET|INTERNAL_SECRET. Audita só quando mediu ou avisou.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { frasesDaLicao, licaoDosPosts } from "@/lib/publicacoes/licao";
import { contasDoInstagram, medirConta, postsMedidos, type ContaDoInstagram } from "@/lib/publicacoes/numeros";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Admin = ReturnType<typeof createAdminClient>;

/** O aviso de segunda. Devolve se avisou; o título leva o dia, então a segunda rodada do mesmo dia não repete. */
async function avisarLicao(admin: Admin, c: ContaDoInstagram, agora: Date): Promise<boolean> {
  const fuso = await lerFusoDaOrganizacao(admin, c.organizationId);
  if (new Intl.DateTimeFormat("en-US", { timeZone: fuso, weekday: "short" }).format(agora) !== "Mon") return false;
  const frases = frasesDaLicao(licaoDosPosts(await postsMedidos(admin, c.organizationId, agora, [c.ref]), agora, fuso));
  if (frases.length === 0) return false;
  const [ano, mes, dia] = new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(agora).split("-");
  const title = `O que seus posts ensinaram · ${c.nome} · ${dia}/${mes}/${ano}`;
  const { data: existente, error } = await admin.from("agent_inbox_items").select("id").eq("organization_id", c.organizationId).eq("title", title).limit(1);
  if (error || (existente ?? []).length > 0) return false;
  const { error: e2 } = await admin.from("agent_inbox_items").insert({
    organization_id: c.organizationId,
    kind: "other",
    severity: "info",
    title,
    body: `${frases.map((f) => `• ${f}`).join("\n")}\n\nÉ indício, não prova: repita o que foi melhor nos próximos posts e confira na semana seguinte. Os números de cada post estão em Calendário de posts › Números.`,
  });
  if (e2) throw new Error(`aviso não gravado: ${e2.message}`);
  return true;
}

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  const admin = createAdminClient();
  const agora = new Date();
  const total = { contas: 0, posts: 0, sem_permissao: 0, recusados: 0, falhas: 0, avisos: 0 };
  try {
    for (const c of await contasDoInstagram(admin)) {
      total.contas += 1;
      try {
        const m = await medirConta(admin, c, { fetch, agora });
        total.posts += m.posts;
        total.recusados += m.recusados;
        if (m.semPermissao) total.sem_permissao += 1;
        if (await avisarLicao(admin, c, agora)) total.avisos += 1;
      } catch (e) {
        total.falhas += 1;
        logger.warn("[numeros-dos-posts] conta não medida", { org: c.organizationId, requestId, erro: e instanceof Error ? e.message : String(e) });
      }
    }
  } catch (e) {
    logger.error("[numeros-dos-posts] rodada falhou", { requestId, erro: e instanceof Error ? e.message : String(e) });
    return fail("internal_error", "números dos posts falhou", 500, { requestId });
  }
  if (total.posts > 0 || total.avisos > 0) {
    void audit({ action: "cron.numeros_dos_posts", requestId, bypassedRls: true, metadata: total });
  }
  return ok(total, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
