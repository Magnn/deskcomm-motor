/**
 * GET /api/v1/contacts/[id]/resumo-da-cliente — o resumo da cliente no painel da conversa (pedido do dono em
 * 07/12/2026): a temperatura do lead (a faixa que a IA calcula, `crm_lead_scores`), quanto ela já deixou, a entrada
 * (a primeira compra), os dias em que ela compra e a próxima oferta pela regra da oferta proativa.
 *
 * O contato é autorizado pela RLS (cliente com a sessão de quem pede); o resto lê com o service role SEMPRE preso à
 * organização desse contato. A sugestão que falha não derruba o resumo: vem `null`.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { sugestaoDeOfertaParaContato } from "@/lib/agent-engine/edge/crm/oferta-proativa";
import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { ok, fail } from "@/lib/api/wrappers";
import { idadeEm, origemDoContato } from "@/lib/contacts/origem-do-contato";
import { resumoDasCompras, type LinhaDaReceita } from "@/lib/contacts/resumo-da-cliente";
import { custoDeIa, restanteDaCliente, usoDoApp } from "@/lib/contacts/situacao-da-cliente";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function produtoDaLinha(metadata: unknown): string | null {
  const p = metadata !== null && typeof metadata === "object" ? (metadata as Record<string, unknown>).produto : null;
  return typeof p === "string" ? p : null;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const requestId = randomUUID();
  const { id: contactId } = await ctx.params;
  const supabase = await createClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) return fail("unauthenticated", "Auth required.", 401, { requestId });

  const { data: contato, error: scopeError } = await supabase
    .from("contacts")
    .select("organization_id, created_at, is_anonymized, source, source_metadata, birthdate")
    .eq("id", contactId)
    .maybeSingle();
  if (scopeError) return fail("internal_error", scopeError.message, 500, { requestId });
  if (!contato) return fail("not_found", "Contato não encontrado.", 404, { requestId });
  const orgId = contato.organization_id as string;

  const admin = createAdminClient();
  const [receita, leads, org] = await Promise.all([
    admin
      .from("revenue_ledger")
      .select("event_type, amount_cents, occurred_at, metadata")
      .eq("organization_id", orgId)
      .eq("contact_id", contactId)
      .order("occurred_at", { ascending: true })
      .limit(500),
    admin
      .from("crm_leads")
      .select("id, updated_at, crm_lead_scores(ai_probability, ai_probability_band, ai_probability_reason)")
      .eq("organization_id", orgId)
      .eq("contact_id", contactId)
      .order("updated_at", { ascending: false })
      .limit(5),
    admin.from("organizations").select("timezone").eq("id", orgId).maybeSingle(),
  ]);
  if (receita.error) return fail("internal_error", receita.error.message, 500, { requestId });

  const linhas: LinhaDaReceita[] = (receita.data ?? []).map((l) => ({
    event_type: l.event_type as string,
    amount_cents: Number(l.amount_cents),
    occurred_at: l.occurred_at as string,
    produto: produtoDaLinha(l.metadata),
  }));
  const agora = new Date();
  const compras = resumoDasCompras(linhas, agora, (org.data?.timezone as string | null) ?? "America/Sao_Paulo");

  // A temperatura do lead mais recente que tem nota.
  type Nota = { ai_probability: number | null; ai_probability_band: string | null; ai_probability_reason: string | null };
  const notas = (leads.data ?? []).flatMap((l) => {
    const n = (l as { crm_lead_scores: Nota | Nota[] | null }).crm_lead_scores;
    return (Array.isArray(n) ? n : n ? [n] : []).filter((x) => x.ai_probability_band);
  });
  const nota = notas[0] ?? null;

  // Cada pedaço falha sozinho: vira `null` e o resto do resumo aparece.
  const pool = getRequestPool();
  const sozinho = <T,>(nome: string, p: Promise<T>) =>
    p.catch((e: unknown) => {
      logger.warn(`[resumo-da-cliente] ${nome} falhou`, { requestId, erro: e instanceof Error ? e.message : String(e) });
      return null;
    });
  // Anonimizado não ganha oferta nem cobrança: a ficha existe para provar o apagamento.
  const [sugestao, restante, app, custo_ia] = await Promise.all([
    contato.is_anonymized ? null : sozinho("sugestão de oferta", sugestaoDeOfertaParaContato(pool, orgId, contactId, agora)),
    contato.is_anonymized ? null : sozinho("restante", restanteDaCliente(pool, orgId, contactId)),
    sozinho("app", usoDoApp(pool, orgId, contactId)),
    sozinho("custo de IA", custoDeIa(pool, orgId, contactId)),
  ]);

  return ok(
    {
      origem: origemDoContato(contato.source as string | null, contato.source_metadata),
      idade: idadeEm(contato.birthdate as string | null, agora),
      restante,
      app,
      custo_ia,
      temperatura: nota
        ? { faixa: nota.ai_probability_band, probabilidade: nota.ai_probability, motivo: nota.ai_probability_reason }
        : null,
      cliente_desde: contato.created_at,
      ...compras,
      sugestao,
    },
    { requestId },
  );
}
