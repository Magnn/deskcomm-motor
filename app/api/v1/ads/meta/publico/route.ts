/**
 * GET /api/v1/ads/meta/publico — PÚBLICO E MOMENTO: quem compra (idade) e quando (hora, dia da
 * semana, dia do mês), com o gasto da plataforma ao lado.
 *
 * Plataforma: gasto, conversas e compras da conta quebrados por idade e por hora (`lerQuebraDaConta`).
 * Banco: `fn_publico_e_momento` (migration 0980) no fuso da organização. Cruzamento puro em
 * `lib/anuncio/publico-e-momento.ts`.
 *
 * Read-only ⇒ sem audit. Piso `manager`, como as outras rotas de anúncio. Service role com
 * `p_org` da sessão, nunca do pedido.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { montarPublicoEMomento, type PublicoEMomentoDoBanco } from "@/lib/anuncio/publico-e-momento";
import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerQuebraDaConta } from "@/lib/plataformas-de-anuncio/meta/insights";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaDeFalha, respostaSemConexao } from "../_falha";

export const dynamic = "force-dynamic";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DIA_MS = 24 * 60 * 60 * 1000;

const querySchema = z
  .object({
    account_id: z.string().regex(/^act_\d+$/, "conta no formato act_<id>"),
    from: z.string().regex(DATA, "data no formato AAAA-MM-DD"),
    to: z.string().regex(DATA, "data no formato AAAA-MM-DD"),
  })
  .refine((v) => v.from <= v.to, { message: "o início do período não pode ser depois do fim", path: ["from"] });

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const { org } = authz;

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return fail("validation_failed", "Parâmetros inválidos.", 422, { requestId, details: parsed.error.flatten() });
  }
  const { account_id: contaId, from: de, to: ate } = parsed.data;

  const admin = createAdminClient();
  const credencial = await lerCredencialDeLeitura(admin, org.orgId, "meta_ads");
  if (!credencial.ok) return respostaSemConexao(credencial.motivo, { requestId });
  const token = credencial.credencial.accessToken;
  const fuso = await lerFusoDaOrganizacao(admin, org.orgId);

  const [idade, hora, banco] = await Promise.all([
    lerQuebraDaConta(token, contaId, de, ate, "idade"),
    lerQuebraDaConta(token, contaId, de, ate, "hora"),
    // Folga de um dia no fim cobre qualquer fuso, como em `resultado-por-anuncio`.
    admin.rpc("fn_publico_e_momento", {
      p_org: org.orgId,
      p_de: new Date(`${de}T00:00:00Z`).toISOString(),
      p_ate: new Date(new Date(`${ate}T00:00:00Z`).getTime() + DIA_MS).toISOString(),
      p_fuso: fuso,
    }),
  ]);

  if (!idade.ok) return respostaDeFalha(idade.falha, idade.detalhe, { requestId });
  if (!hora.ok) return respostaDeFalha(hora.falha, hora.detalhe, { requestId });
  if (banco.error || !banco.data) {
    return fail("internal_error", "Erro ao ler quem comprou e quando.", 500, { requestId });
  }

  return ok(
    {
      ...montarPublicoEMomento({
        banco: banco.data as unknown as PublicoEMomentoDoBanco,
        idadeNaPlataforma: idade.dados,
        horaNaPlataforma: hora.dados,
      }),
      periodo: { from: de, to: ate },
      fuso,
      lido_em: new Date().toISOString(),
    },
    { requestId },
  );
}
