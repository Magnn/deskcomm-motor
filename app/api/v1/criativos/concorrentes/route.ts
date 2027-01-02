/**
 * /api/v1/criativos/concorrentes (manager+) — a vigia de concorrentes (`lib/criativos/vigia.ts`).
 * GET — as marcas acompanhadas, com os anúncios guardados. POST `{ nome, link? }` — passa a acompanhar uma marca.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { lerVigia, marcaSchema, paginaDoLink, TETO_DE_MARCAS } from "@/lib/criativos/vigia";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  return ok(await lerVigia(createAdminClient(), authz.org.orgId), { requestId });
}

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const corpo = marcaSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", corpo.error.issues[0]?.message ?? "Dados inválidos.", 422, { requestId });

  const admin = createAdminClient();
  const orgId = authz.org.orgId;
  const { count } = await admin.from("concorrentes").select("id", { count: "exact", head: true }).eq("organization_id", orgId);
  if ((count ?? 0) >= TETO_DE_MARCAS) return fail("unprocessable", `A vigia acompanha até ${TETO_DE_MARCAS} marcas. Tire uma para pôr outra.`, 422, { requestId });

  const { data, error } = await admin
    .from("concorrentes")
    .insert({ organization_id: orgId, nome: corpo.data.nome, pagina_id: corpo.data.link ? paginaDoLink(corpo.data.link) : null })
    .select("id")
    .single();
  if (error?.code === "23505") return fail("conflict", "Essa marca já está na vigia.", 409, { requestId });
  if (error) throw new Error(error.message);
  await audit({ action: "criativos.concorrente_criado", organizationId: orgId, actorUserId: authz.user.id, resourceType: "concorrente", resourceId: data.id, requestId });
  return ok({ id: data.id }, { requestId, status: 201 });
}
