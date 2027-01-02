/**
 * /api/v1/criativos/concorrentes/[id] (manager+) — uma marca da vigia.
 * POST — "já olhei esta semana". DELETE — para de acompanhar e apaga as leituras dela.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { marcarOlhada } from "@/lib/criativos/vigia";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function mudar(ctx: Ctx, acao: "criativos.concorrente_olhado" | "criativos.concorrente_removido"): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail("not_found", "Marca não encontrada.", 404, { requestId });

  const admin = createAdminClient();
  const orgId = authz.org.orgId;
  let achou: boolean;
  if (acao === "criativos.concorrente_olhado") achou = await marcarOlhada(admin, orgId, id, new Date());
  else {
    const { data, error } = await admin.from("concorrentes").delete().eq("organization_id", orgId).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    achou = (data ?? []).length > 0;
  }
  if (!achou) return fail("not_found", "Marca não encontrada.", 404, { requestId });
  await audit({ action: acao, organizationId: orgId, actorUserId: authz.user.id, resourceType: "concorrente", resourceId: id, requestId });
  return ok({ id }, { requestId });
}

export async function POST(_req: NextRequest, ctx: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  return supportDenied ?? mudar(ctx, "criativos.concorrente_olhado");
}

export async function DELETE(_req: NextRequest, ctx: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  return supportDenied ?? mudar(ctx, "criativos.concorrente_removido");
}
