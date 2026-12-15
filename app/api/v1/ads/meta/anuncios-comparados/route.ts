/**
 * GET /api/v1/ads/meta/anuncios-comparados — cada anúncio que rodou nos últimos 14 dias, com o
 * retorno REAL no período todo e nos 14 dias, o retorno que a plataforma diz e a sugestão
 * (manter, observar, caindo, pausar, pouco dado). Regra em `lib/anuncio/comparacao-por-anuncio.ts`.
 *
 * As janelas são fixas (todo o histórico; 14 dias até ontem no fuso da organização) e não seguem o
 * período escolhido na tela: a pergunta aqui é "este anúncio ainda está bom?", não "como foi o mês".
 *
 * Read-only ⇒ sem audit. Piso `manager`. Service role com `p_org` da sessão.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { compararAnuncios } from "@/lib/anuncio/comparacao-por-anuncio";
import type { FunilDoAnuncio } from "@/lib/anuncio/resultado-por-anuncio";
import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerAnunciosComCompras, lerVeiculacaoDosAnuncios } from "@/lib/plataformas-de-anuncio/meta/insights";
import { diaNoFuso, lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaDeFalha, respostaSemConexao } from "../_falha";

export const dynamic = "force-dynamic";

const DIA_MS = 24 * 60 * 60 * 1000;
const DIAS_RECENTES = 14;
/** Antes de qualquer contato possível: o funil do "período todo" começa aqui. */
const INICIO_DE_TUDO = "2000-01-01T00:00:00Z";

const querySchema = z.object({ account_id: z.string().regex(/^act_\d+$/, "conta no formato act_<id>") });

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const { org } = authz;

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return fail("validation_failed", "Parâmetros inválidos.", 422, { requestId, details: parsed.error.flatten() });
  }
  const contaId = parsed.data.account_id;

  const admin = createAdminClient();
  const credencial = await lerCredencialDeLeitura(admin, org.orgId, "meta_ads");
  if (!credencial.ok) return respostaSemConexao(credencial.motivo, { requestId });
  const token = credencial.credencial.accessToken;

  // 14 dias inteiros até ontem: o dia corrente está incompleto e a plataforma ainda o reprocessa.
  const fuso = await lerFusoDaOrganizacao(admin, org.orgId);
  const agora = Date.now();
  const ate = diaNoFuso(new Date(agora - DIA_MS), fuso);
  const de = diaNoFuso(new Date(agora - DIAS_RECENTES * DIA_MS), fuso);

  const funilDo = async (inicio: string) => {
    const { data, error } = await admin.rpc("fn_resultado_por_anuncio", {
      p_org: org.orgId,
      p_de: inicio,
      // Folga de um dia cobre qualquer fuso, como em `resultado-por-anuncio`.
      p_ate: new Date(new Date(`${ate}T00:00:00Z`).getTime() + 2 * DIA_MS).toISOString(),
    });
    return error ? null : ((data ?? []) as unknown as FunilDoAnuncio[]);
  };

  const [recente, funilTotal, funilRecente] = await Promise.all([
    lerAnunciosComCompras(token, contaId, { de, ate }),
    funilDo(INICIO_DE_TUDO),
    funilDo(new Date(`${de}T00:00:00Z`).toISOString()),
  ]);
  if (!recente.ok) return respostaDeFalha(recente.falha, recente.detalhe, { requestId });
  if (funilTotal === null || funilRecente === null) {
    return fail("internal_error", "Erro ao ler as vendas por anúncio.", 500, { requestId });
  }

  // O período todo só dos que rodaram: a conta inteira passa de 500 anúncios (medido em 15/12/2026).
  const rodaram = recente.dados.filter((a) => a.gastoCents > 0).map((a) => a.adId);
  const [total, veiculacao] = await Promise.all([
    lerAnunciosComCompras(token, contaId, "maximo", rodaram),
    lerVeiculacaoDosAnuncios(token, contaId, rodaram),
  ]);
  if (!total.ok) return respostaDeFalha(total.falha, total.detalhe, { requestId });

  return ok(
    {
      anuncios: compararAnuncios({ total: total.dados, recente: recente.dados, funilTotal, funilRecente, veiculacao }),
      recente: { from: de, to: ate },
      lido_em: new Date().toISOString(),
    },
    { requestId },
  );
}
