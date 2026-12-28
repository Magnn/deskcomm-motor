/**
 * GET /api/v1/criativos/retencao?dias=7|14|30 (manager) — a curva de retenção de cada vídeo da conta de anúncios
 * padrão no período, com a média da conta e o segundo em que cada um perde gente além do normal
 * (`lib/criativos/retencao.ts`). Só leitura na Meta ⇒ sem audit.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { lerCurvas, mediaDaConta, quedaContraAMedia } from "@/lib/criativos/retencao";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerCurvasDeRetencao } from "@/lib/plataformas-de-anuncio/meta/insights";
import { diaNoFuso, lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaDeFalha, respostaSemConexao } from "../../ads/meta/_falha";

export const dynamic = "force-dynamic";

const querySchema = z.object({ dias: z.enum(["7", "14", "30"]).default("7") });

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return fail("validation_failed", "Parâmetros inválidos.", 422, { requestId, details: parsed.error.flatten() });

  const admin = createAdminClient();
  const credencial = await lerCredencialDeLeitura(admin, authz.org.orgId, "meta_ads");
  if (!credencial.ok) return respostaSemConexao(credencial.motivo, { requestId });
  const conta = credencial.credencial.contaPadrao;
  if (!conta) return fail("unprocessable", "Escolha a conta de anúncios padrão na conexão com a Meta.", 422, { requestId });

  const fuso = await lerFusoDaOrganizacao(admin, authz.org.orgId);
  const agora = new Date();
  const ate = diaNoFuso(agora, fuso);
  const de = diaNoFuso(new Date(agora.getTime() - (Number(parsed.data.dias) - 1) * 86_400_000), fuso);

  const leitura = await lerCurvasDeRetencao(credencial.credencial.accessToken, conta, de, ate);
  if (!leitura.ok) return respostaDeFalha(leitura.falha, leitura.detalhe, { requestId });

  const curvas = lerCurvas(leitura.dados);
  const media = mediaDaConta(curvas);
  return ok(
    {
      de,
      ate,
      media,
      anuncios: curvas.map((c) => ({ ...c, queda: media && !c.poucoDado ? quedaContraAMedia(c.curva, media) : null })),
    },
    { requestId },
  );
}
