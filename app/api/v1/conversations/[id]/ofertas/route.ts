/**
 * GET /api/v1/conversations/[id]/ofertas — os botões de oferta do painel da conversa: as ofertas da tabela de
 * preço do agente que atende ESTA conversa e quando cada uma foi dita a esta pessoa pela última vez.
 *
 * O clique não passa por aqui: ele pede um rascunho em `POST …/draft-reply` com `{ oferta }`, que vai para a
 * caixa de revisão. Esta rota só lê.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { loadConversationAgentConfig } from "@/lib/agent-engine/agent/agent-config";
import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { ofertasDaTabela, ultimaVezOfertada } from "@/lib/contacts/ofertas-do-painel";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const requestId = randomUUID();
  const auth = await requireRole("agent", { requestId, resource: "conversations" });
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;
  const db = await createClient();
  const { data: conversa } = await db
    .from("conversations")
    .select("id, contact_id, channel_session_id")
    .eq("organization_id", auth.org.orgId)
    .eq("id", id)
    .maybeSingle();
  if (!conversa) return fail("not_found", "Conversa não encontrada.", 404, { requestId });
  if (!conversa.contact_id || !conversa.channel_session_id) return ok({ ofertas: [] }, { requestId });

  const pool = getRequestPool();
  const agente = await loadConversationAgentConfig(pool, auth.org.orgId, conversa.id, conversa.channel_session_id);
  const ofertas = ofertasDaTabela(agente?.pricing);
  // O histórico é enfeite: se a leitura falhar, os botões aparecem sem o "já ofertado".
  const ditas = await ultimaVezOfertada(pool, auth.org.orgId, conversa.contact_id, ofertas.map((o) => o.nome)).catch((e: unknown) => {
    logger.warn("[ofertas] leitura do histórico falhou", { requestId, erro: e instanceof Error ? e.message : String(e) });
    return new Map<string, string>();
  });
  return ok({ ofertas: ofertas.map((o) => ({ ...o, ofertada_em: ditas.get(o.nome) ?? null })) }, { requestId });
}
