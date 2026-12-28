/**
 * DELETE /api/v1/publicacoes/contas/[id] (manager+) — tira uma conta do Pinterest ou do Kwai do calendário.
 *
 * Arquiva (a linha fica, para o histórico das publicações que saíram por ela) e apaga os tokens: conta tirada não
 * guarda chave de ninguém. O que estava agendado para ela falha com "a conta foi desconectada" (`motor.ts`).
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "contas_de_publicacao" });
  if (!authz.ok) return authz.response;
  const { id } = await params;
  const agora = new Date().toISOString();
  const { data, error } = await createAdminClient()
    .from("contas_de_publicacao")
    .update({ archived_at: agora, access_token_encrypted: null, refresh_token_encrypted: null, updated_at: agora })
    .eq("organization_id", authz.org.orgId)
    .eq("id", id)
    .is("archived_at", null)
    .select("id, rede");
  if (error) return fail("internal_error", error.message, 500, { requestId });
  if ((data ?? []).length === 0) return fail("not_found", "Conta não encontrada.", 404, { requestId });
  await audit({
    action: "publicacao.conta_removida",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "conta_de_publicacao",
    resourceId: id,
    requestId,
    metadata: { rede: (data![0] as { rede: string }).rede },
  });
  return ok({ removida: true }, { requestId });
}
