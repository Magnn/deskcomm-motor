/**
 * GET /api/v1/contacts/[id]/custo-e-lucro — quanto custou trazer esta pessoa (custo por lead do anúncio dela
 * na semana em que entrou) e o lucro dela (faturamento − aquisição − IA), para o resumo no painel da conversa.
 *
 * Rota à parte do resumo porque espera a Meta: o resumo abre com o que está no banco. `manager` para cima,
 * como as telas de resultado e de campanhas — custo é da empresa inteira, não de quem atende.
 * O gasto lido fica 6 horas em memória por anúncio e semana: o mesmo anúncio serve muitos contatos.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { janelaDaEntrada, leadsDoAnuncioNaJanela, lucroDaCliente } from "@/lib/contacts/custo-e-lucro";
import { idDoAnuncio } from "@/lib/contacts/origem-do-contato";
import { resumoDasCompras } from "@/lib/contacts/resumo-da-cliente";
import { custoDeIa } from "@/lib/contacts/situacao-da-cliente";
import { logger } from "@/lib/logger";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerGastoDeUmAnuncio } from "@/lib/plataformas-de-anuncio/meta/insights";
import { lerCotacaoDoDolar } from "@/lib/resultado/cotacao-do-dolar";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Gasto = Awaited<ReturnType<typeof lerGastoDeUmAnuncio>>;
// shortcut: cache por processo (some no deploy, não é dividido entre réplicas); vira tabela se a cota da Meta apertar.
const guardados = new Map<string, { ate: number; gasto: Gasto }>();
const VALIDADE_MS = 6 * 3_600_000;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const requestId = randomUUID();
  const auth = await requireRole("manager", { requestId, resource: "reports" });
  if (!auth.ok) return auth.response;
  const orgId = auth.org.orgId;
  const { id: contactId } = await ctx.params;

  const admin = createAdminClient();
  const { data: contato } = await admin
    .from("contacts")
    .select("created_at, source_metadata, is_anonymized")
    .eq("organization_id", orgId)
    .eq("id", contactId)
    .maybeSingle();
  if (!contato) return fail("not_found", "Contato não encontrado.", 404, { requestId });

  const pool = getRequestPool();
  const agora = new Date();
  const [fuso, receita, ia, cotacao] = await Promise.all([
    lerFusoDaOrganizacao(admin, orgId),
    admin.from("revenue_ledger").select("event_type, amount_cents, occurred_at").eq("organization_id", orgId).eq("contact_id", contactId).limit(500),
    custoDeIa(pool, orgId, contactId).catch(() => null),
    lerCotacaoDoDolar(agora).catch(() => null),
  ]);
  const faturamentoCents = resumoDasCompras(
    (receita.data ?? []).map((l) => ({ event_type: l.event_type as string, amount_cents: Number(l.amount_cents), occurred_at: l.occurred_at as string, produto: null })),
    agora,
  ).faturamento_cents;

  const anuncioId = contato.is_anonymized ? null : idDoAnuncio(contato.source_metadata);
  let aquisicao: {
    anuncio_id: string;
    de: string;
    ate: string;
    gasto_cents: number | null;
    moeda: string | null;
    leads: number;
    custo_por_lead_cents: number | null;
    motivo: "sem_conexao" | "sem_leitura" | null;
  } | null = null;

  if (anuncioId) {
    const { de, ate } = janelaDaEntrada(contato.created_at as string, fuso);
    const leads = await leadsDoAnuncioNaJanela(pool, orgId, anuncioId, de, ate, fuso).catch(() => 0);
    const credencial = await lerCredencialDeLeitura(admin, orgId, "meta_ads");
    let gasto: Gasto = null;
    let motivo: "sem_conexao" | "sem_leitura" | null = null;
    if (!credencial.ok) {
      motivo = "sem_conexao";
    } else {
      const chave = `${orgId}|${anuncioId}|${de}|${ate}`;
      const guardado = guardados.get(chave);
      if (guardado && guardado.ate > agora.getTime()) {
        gasto = guardado.gasto;
      } else {
        gasto = await lerGastoDeUmAnuncio(credencial.credencial.accessToken, anuncioId, de, ate).catch((e: unknown) => {
          logger.warn("[custo-e-lucro] leitura do gasto falhou", { requestId, erro: e instanceof Error ? e.message : String(e) });
          return null;
        });
        if (gasto) guardados.set(chave, { ate: agora.getTime() + VALIDADE_MS, gasto });
      }
      if (!gasto) motivo = "sem_leitura";
    }
    aquisicao = {
      anuncio_id: anuncioId,
      de,
      ate,
      gasto_cents: gasto?.gastoCents ?? null,
      moeda: gasto?.moeda ?? null,
      leads,
      custo_por_lead_cents: gasto && leads > 0 ? Math.round(gasto.gastoCents / leads) : null,
      motivo,
    };
  }

  const lucro = lucroDaCliente({
    faturamentoCents,
    aquisicao: aquisicao?.custo_por_lead_cents != null ? { cents: aquisicao.custo_por_lead_cents, moeda: aquisicao.moeda } : null,
    veioDeAnuncio: anuncioId !== null,
    iaUsdCents: ia?.usd_cents ?? null,
    cotacao: cotacao?.reais ?? null,
  });

  return ok({ faturamento_cents: faturamentoCents, aquisicao, lucro, cotacao }, { requestId });
}
