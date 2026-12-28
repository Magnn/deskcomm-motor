/**
 * GET /api/v1/publicacoes/contas/[id]/pastas (manager+) — as pastas de uma conta do Pinterest, para escolher onde
 * o pin sai. Lê na hora pelo Pinterest (renovando o token se preciso): pasta criada lá aparece aqui sem cache.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { PinterestError, pastasDaConta } from "@/lib/channels/pinterest/api";
import { contasParaPublicar } from "@/lib/publicacoes/servidor";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "contas_de_publicacao" });
  if (!authz.ok) return authz.response;
  const { id } = await params;
  const contas = await contasParaPublicar(createAdminClient(), authz.org.orgId, [id], { fetch, agora: new Date() }).catch(() => null);
  const conta = contas?.get(id);
  if (!conta || conta.rede !== "pinterest") return fail("not_found", "Conta do Pinterest não encontrada.", 404, { requestId });
  if (conta.erro) return fail("state_conflict", conta.erro, 409, { requestId });
  try {
    return ok({ pastas: await pastasDaConta(fetch, conta.token) }, { requestId });
  } catch (e) {
    return fail("upstream_unavailable", e instanceof PinterestError ? e.detalhe : "O Pinterest não respondeu.", 502, { requestId });
  }
}
