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

import { lerComparacaoDaConta } from "@/lib/anuncio/comparacao-da-conta";
import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaDeFalha, respostaSemConexao } from "../_falha";

export const dynamic = "force-dynamic";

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

  const fuso = await lerFusoDaOrganizacao(admin, org.orgId);
  const leitura = await lerComparacaoDaConta(admin, { org: org.orgId, token, contaId, fuso });
  if (!leitura.ok) {
    if (leitura.falha === "funil") return fail("internal_error", "Erro ao ler as vendas por anúncio.", 500, { requestId });
    return respostaDeFalha(leitura.falha, leitura.detalhe, { requestId });
  }

  return ok({ ...leitura.dados, lido_em: new Date().toISOString() }, { requestId });
}
