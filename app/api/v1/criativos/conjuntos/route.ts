/**
 * GET /api/v1/criativos/conjuntos (admin) — os conjuntos da conta de anúncios padrão, com os de TESTE primeiro, para o
 * estúdio escolher onde a variação sobe pausada (18/12/2026). Só leitura na Meta.
 */
import { randomUUID } from "node:crypto";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { ErroNaMeta, conjuntosDaConta } from "@/lib/plataformas-de-anuncio/meta/anuncio-com-texto-novo";
import { createAdminClient } from "@/lib/supabase/admin";
import { respostaSemConexao } from "../../ads/meta/_falha";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const credencial = await lerCredencialDeLeitura(createAdminClient(), authz.org.orgId, "meta_ads");
  if (!credencial.ok) return respostaSemConexao(credencial.motivo, { requestId });
  if (!credencial.credencial.contaPadrao) return fail("unprocessable", "Escolha a conta de anúncios padrão na conexão com a Meta.", 422, { requestId });
  try {
    return ok(await conjuntosDaConta(credencial.credencial.accessToken, credencial.credencial.contaPadrao), { requestId });
  } catch (err) {
    return fail("bad_gateway", err instanceof ErroNaMeta ? err.message : "A Meta não respondeu agora.", 502, { requestId });
  }
}
