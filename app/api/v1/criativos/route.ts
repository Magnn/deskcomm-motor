/**
 * POST /api/v1/criativos (manager+) — gera os ângulos do Estúdio de criativos (`lib/criativos/gerar.ts`) e guarda cada
 * um com o código CR-XXXXX (`lib/criativos/guardados.ts`). Nada é publicado aqui: subir na Meta é `[id]/meta`.
 * GET — os criativos guardados, com o que cada anúncio publicado já trouxe.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { briefingSchema, gerarCriativos } from "@/lib/criativos/gerar";
import { guardarAngulos, listarCriativos } from "@/lib/criativos/guardados";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { mensagemDoErroDeRascunho } from "@/lib/rascunho-ia/gerar";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  return ok(await listarCriativos(createAdminClient(), authz.org.orgId), { requestId });
}

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const lido = briefingSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Briefing inválido.", 422, { requestId });

  const admin = createAdminClient();
  const gerado = await gerarCriativos(admin, authz.org.orgId, lido.data);
  if (!gerado.ok) {
    const mensagem = gerado.codigo === "campeao_nao_encontrado" ? "Esse anúncio não aparece entre os que trouxeram venda no período." : mensagemDoErroDeRascunho(gerado.codigo);
    return fail("unprocessable", mensagem, 422, { requestId });
  }
  const guardados = await guardarAngulos(admin, { organizationId: authz.org.orgId, userId: authz.user.id, // O texto do anúncio do concorrente não fica guardado: é de outra marca, e a estrutura já está nos ângulos.
    briefing: { ...lido.data, concorrente: undefined }, angulos: gerado.resultado.angulos });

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
      ...(lido.data.variar ? { variou: lido.data.variar } : {}),
      ...(lido.data.concorrente ? { concorrente: true, copias_barradas: gerado.resultado.angulos.filter((x) => x.fiscal.some((f) => f.regra === "copia_do_concorrente" || f.regra === "marca_do_concorrente")).length } : {}),
      gatilhos: gerado.resultado.angulos.map((a) => a.gatilho),
    },
  });
  return ok({ ...gerado.resultado, angulos: gerado.resultado.angulos.map((a, i) => ({ ...a, ...guardados[i] })) }, { requestId });
}
