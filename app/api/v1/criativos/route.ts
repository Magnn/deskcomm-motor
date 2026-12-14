/**
 * POST /api/v1/criativos (manager+) — gera os ângulos do Estúdio de criativos (`lib/criativos/gerar.ts`).
 * Nada é gravado nem publicado: a resposta é o rascunho que a pessoa copia, ajusta e leva ao anúncio.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { briefingSchema, gerarCriativos } from "@/lib/criativos/gerar";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { mensagemDoErroDeRascunho } from "@/lib/rascunho-ia/gerar";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const lido = briefingSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Briefing inválido.", 422, { requestId });

  const gerado = await gerarCriativos(createAdminClient(), authz.org.orgId, lido.data);
  if (!gerado.ok) return fail("unprocessable", mensagemDoErroDeRascunho(gerado.codigo), 422, { requestId });

  await audit({
    action: "criativos.gerados",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "criativos",
    resourceId: requestId,
    requestId,
    metadata: {
      angulos: gerado.resultado.angulos.length,
      bloqueios: gerado.resultado.angulos.filter((a) => a.fiscal.some((x) => x.gravidade === "bloqueia")).length,
      vencedores: gerado.resultado.fontes.vencedores.length,
    },
  });
  return ok(gerado.resultado, { requestId });
}
