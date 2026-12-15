/**
 * Fecha na Central os avisos de "alguém ficou sem resposta" que a conversa já superou (`lib/ai/central-superada.ts`).
 * Varredura de banco, sem rede. Rodada sem efeito não audita.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { avisosSuperados, KINDS_SUPERAVEIS, type AvisoAbertoDaConversa } from "@/lib/ai/central-superada";
import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const LIMITE = 500;
const LOTE = 100;
const NOTA = "\n\nResolvido pelo sistema: a conversa recebeu resposta depois deste aviso.";

interface Linha {
  id: string;
  organization_id: string;
  ref_kind: string | null;
  ref_id: string | null;
  created_at: string;
  body: string | null;
}

const lotes = <T,>(xs: T[]): T[][] => Array.from({ length: Math.ceil(xs.length / LOTE) }, (_, i) => xs.slice(i * LOTE, (i + 1) * LOTE));

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("agent_inbox_items")
    .select("id, organization_id, ref_kind, ref_id, created_at, body")
    .in("kind", [...KINDS_SUPERAVEIS])
    .eq("status", "open")
    .in("ref_kind", ["conversation", "job_queue"])
    .order("created_at", { ascending: true })
    .limit(LIMITE);
  if (error) {
    logger.error("[central-superada] leitura dos avisos falhou", { detail: error.message, requestId });
    return fail("internal_error", error.message, 500, { requestId });
  }
  const linhas = (data ?? []) as Linha[];

  // O contato de cada aviso, pela referência, sempre dentro da organização do próprio aviso.
  const contatoDe = new Map<string, string>();
  for (const [tabela, refKind] of [["conversations", "conversation"], ["job_queue", "job_queue"]] as const) {
    const ids = linhas.filter((l) => l.ref_kind === refKind && l.ref_id).map((l) => l.ref_id!);
    for (const lote of lotes(ids)) {
      const { data: refs } = await admin.from(tabela).select("id, organization_id, contact_id").in("id", lote);
      for (const r of (refs ?? []) as { id: string; organization_id: string; contact_id: string | null }[]) {
        if (r.contact_id) contatoDe.set(`${r.organization_id}:${r.id}`, r.contact_id);
      }
    }
  }
  const avisos: (AvisoAbertoDaConversa & { org: string; body: string | null })[] = linhas.map((l) => ({
    id: l.id,
    org: l.organization_id,
    body: l.body,
    contatoId: l.ref_id ? (contatoDe.get(`${l.organization_id}:${l.ref_id}`) ?? null) : null,
    criadoEm: l.created_at,
  }));

  // A resposta mais recente enviada a cada contato, desde o aviso mais velho da leva.
  const ultima = new Map<string, string>();
  const desde = linhas[0]?.created_at;
  const porOrg = new Map<string, Set<string>>();
  for (const a of avisos) if (a.contatoId) (porOrg.get(a.org) ?? porOrg.set(a.org, new Set()).get(a.org)!).add(a.contatoId);
  for (const [org, contatos] of porOrg) {
    for (const lote of lotes([...contatos])) {
      const { data: msgs } = await admin
        .from("messages")
        .select("contact_id, created_at")
        .eq("organization_id", org)
        .in("contact_id", lote)
        .eq("direction", "outbound")
        .in("status", ["sent", "delivered", "read"])
        .gte("created_at", desde!)
        .order("created_at", { ascending: false })
        .limit(5000);
      for (const m of (msgs ?? []) as { contact_id: string; created_at: string }[]) {
        if (!ultima.has(m.contact_id)) ultima.set(m.contact_id, m.created_at);
      }
    }
  }

  const superados = new Set(avisosSuperados(avisos, ultima));
  let resolvidos = 0;
  for (const a of avisos) {
    if (!superados.has(a.id)) continue;
    const { data: feito } = await admin
      .from("agent_inbox_items")
      .update({ status: "resolved", resolved_at: new Date().toISOString(), body: `${a.body ?? ""}${NOTA}` })
      .eq("id", a.id)
      .eq("organization_id", a.org)
      // O `status` no filtro é a trava contra duas rodadas simultâneas.
      .eq("status", "open")
      .select("id")
      .maybeSingle();
    if (feito) resolvidos++;
  }

  if (resolvidos > 0) {
    void audit({
      action: "ai.central_superada_run",
      organizationId: null,
      bypassedRls: true,
      metadata: { lidos: linhas.length, resolvidos },
      requestId,
    });
  }
  return ok({ lidos: linhas.length, resolvidos }, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
