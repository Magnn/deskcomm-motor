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
const LOTE = 100; // ids por `in()` na leitura das referências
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

  // A resposta mais recente enviada a CADA contato. Uma leitura por contato (limit 1): lendo em lote com teto de
  // linhas, quem conversa muito consumia o teto e os outros ficavam sem resposta conhecida (medido no 1º uso).
  const ultima = new Map<string, string>();
  const pares = [...new Map(avisos.filter((a) => a.contatoId).map((a) => [`${a.org}:${a.contatoId}`, a] as const)).values()];
  for (let i = 0; i < pares.length; i += 10) {
    await Promise.all(
      pares.slice(i, i + 10).map(async (a) => {
        const { data: m } = await admin
          .from("messages")
          .select("created_at")
          .eq("organization_id", a.org)
          .eq("contact_id", a.contatoId!)
          .eq("direction", "outbound")
          .in("status", ["sent", "delivered", "read"])
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const quando = (m as { created_at: string } | null)?.created_at;
        if (quando) ultima.set(a.contatoId!, quando);
      }),
    );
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
