/**
 * /api/v1/cron/relatorio-da-meta — toda manhã, um aviso na Central de cada organização com meta de
 * receita (`organizations.settings.metas`): ontem contra a meta, o ritmo do mês, da semana e do
 * trimestre, o que falta por dia e o funil do mês. Ver `lib/venda/relatorio-da-meta.ts`.
 *
 * Um por organização por dia: se já existe o aviso das últimas 20 h, não abre outro — o agendador pode
 * repetir a chamada sem duplicar. Audita só quando abriu aviso.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerPricing } from "@/lib/preco/tipos";
import { lerPainelDeEscala } from "@/lib/venda/painel-de-escala";
import { TITULO_DO_RELATORIO, linhasPorProduto, textoDoRelatorioDoDia, type VendasDoProdutoNoDia } from "@/lib/venda/relatorio-da-meta";

export const dynamic = "force-dynamic";

const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** As linhas por produto: metas próprias dos agentes ativos contra as vendas do trimestre. Falha = relatório sem elas. */
async function porProduto(
  pool: ReturnType<typeof getRequestPool>,
  org: string,
  painel: Awaited<ReturnType<typeof lerPainelDeEscala>>,
): Promise<string[]> {
  if (!painel.plano) return [];
  try {
    const { rows: agentes } = await pool.query<{ config: unknown }>(
      `select config from ai_agents where organization_id = $1 and is_active and archived_at is null`,
      [org],
    );
    const metas: Record<string, number> = {};
    for (const a of agentes) Object.assign(metas, lerPricing(a.config)?.metas_por_produto ?? {});
    if (Object.keys(metas).length === 0) return [];
    const { rows } = await pool.query<VendasDoProdutoNoDia>(
      `select l.metadata->>'produto' as produto, to_char(l.occurred_at at time zone $3, 'YYYY-MM-DD') as dia, count(*)::int as n
         from revenue_ledger l
        where l.organization_id = $1
          and l.event_type = 'charge'
          and l.amount_cents > 0
          and nullif(l.metadata->>'produto', '') is not null
          and l.occurred_at >= ($2::date)::timestamp at time zone $3
          and not exists (
            select 1 from revenue_ledger e
             where e.organization_id = l.organization_id
               and e.event_type in ('refund', 'chargeback')
               and e.external_event_id = l.external_event_id)
        group by 1, 2`,
      [org, painel.plano.trimestre.inicio, painel.fuso],
    );
    return linhasPorProduto(painel, metas, rows);
  } catch (err) {
    logger.warn("[cron.relatorio-da-meta] quebra por produto falhou — relatório sem ela", { org, erro: err instanceof Error ? err.message : String(err) });
    return [];
  }
}

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const pool = getRequestPool();
  const agora = new Date();
  let abertos = 0;
  try {
    const { rows: orgs } = await pool.query<{ id: string }>(
      `select id from organizations where (settings->'metas'->>'receita_mensal_cents') is not null`,
    );
    for (const { id: org } of orgs) {
      const { data: existente } = await admin
        .from("agent_inbox_items")
        .select("id")
        .eq("organization_id", org)
        .eq("kind", "other")
        .like("title", `${TITULO_DO_RELATORIO} — %`)
        .gte("created_at", new Date(agora.getTime() - 20 * 3_600_000).toISOString())
        .limit(1);
      if ((existente ?? []).length > 0) continue;

      // O relatório leva receita e contatos; o gasto com anúncio fica no painel, para quem pode ver.
      const painel = await lerPainelDeEscala(admin, pool, org, { agora, podeVerGasto: false });
      const texto = textoDoRelatorioDoDia(painel, reais, await porProduto(pool, org, painel));
      if (!texto) continue;
      const { error } = await admin.from("agent_inbox_items").insert({
        organization_id: org,
        kind: "other",
        severity: texto.severidade,
        title: texto.titulo,
        body: texto.corpo,
        ref_kind: null,
        ref_id: null,
      });
      if (error) throw new Error(`abrir aviso: ${error.message}`);
      abertos += 1;
    }
  } catch (err) {
    logger.error("[cron.relatorio-da-meta] rodada falhou", { requestId, erro: err instanceof Error ? err.message : String(err) });
    return fail("internal_error", "relatório da meta falhou", 500, { requestId });
  }

  if (abertos > 0) {
    void audit({ action: "cron.relatorio_da_meta", requestId, bypassedRls: true, metadata: { avisos: abertos } });
  }
  return ok({ avisos: abertos }, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
