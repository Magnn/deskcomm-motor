/**
 * PATCH /api/v1/publicacoes/[id] (manager+) — troca texto, mídia, contas, formato ou horário de uma publicação
 *   ainda AGENDADA. DELETE (manager+) — cancela uma publicação agendada (a linha fica, com status cancelado).
 * O que já saiu não se muda daqui: apagar o post é na própria rede.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { corpoDaPublicacao, validarContra } from "@/lib/publicacoes/entrada";
import { COLUNAS_DA_PUBLICACAO, contasPublicaveis } from "@/lib/publicacoes/servidor";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const SO_AGENDADA = "Só dá para mudar ou cancelar uma publicação que ainda não saiu.";

export async function PATCH(req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const { id } = await params;
  const lido = corpoDaPublicacao.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Publicação inválida.", 422, { requestId });
  const admin = createAdminClient();
  const contas = await contasPublicaveis(admin, authz.org.orgId).catch(() => null);
  if (contas === null) return fail("internal_error", "Contas não lidas.", 500, { requestId });
  const problema = validarContra(lido.data, contas, authz.org.orgId);
  if (problema) return fail("validation_failed", problema, 422, { requestId });
  const { data, error } = await admin
    .from("publicacoes")
    .update({
      texto: lido.data.texto,
      formato: lido.data.formato,
      midia_path: lido.data.midia?.caminho ?? null,
      midia_tipo: lido.data.midia?.tipo ?? null,
      contas: lido.data.contas,
      detalhes: lido.data.detalhes,
      agendado_para: lido.data.agendado_para,
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", authz.org.orgId)
    .eq("id", id)
    .eq("status", "agendado")
    .select(COLUNAS_DA_PUBLICACAO);
  if (error) return fail("internal_error", error.message, 500, { requestId });
  if ((data ?? []).length === 0) return fail("state_conflict", SO_AGENDADA, 409, { requestId });
  await audit({ action: "publicacao.alterada", organizationId: authz.org.orgId, actorUserId: authz.user.id, resourceType: "publicacao", resourceId: id, requestId, metadata: { agendado_para: lido.data.agendado_para } });
  return ok({ publicacao: data![0] }, { requestId });
}

export async function DELETE(_req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const { id } = await params;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("publicacoes")
    .update({ status: "cancelado", updated_at: new Date().toISOString() })
    .eq("organization_id", authz.org.orgId)
    .eq("id", id)
    .eq("status", "agendado")
    .select("id");
  if (error) return fail("internal_error", error.message, 500, { requestId });
  if ((data ?? []).length === 0) return fail("state_conflict", SO_AGENDADA, 409, { requestId });
  await audit({ action: "publicacao.cancelada", organizationId: authz.org.orgId, actorUserId: authz.user.id, resourceType: "publicacao", resourceId: id, requestId });
  return ok({ cancelada: true }, { requestId });
}
