/**
 * PATCH /api/v1/area/guias/[id] — o NOME da guia num número (`channel_sessions.metadata.nome_no_perfil`).
 *
 * É a fonte única do nome: o atendimento se apresenta com ele naquele número (`lib/channels/identidade-do-numero.ts`)
 * e o Catálogo da área mostra o mesmo (`lib/area-do-cliente/guias.ts`). Nos números oficiais ninguém gravava este
 * campo (o de QR é preenchido pelo aparelho), então a guia caía no nome do agente em todos os números.
 *
 * Vazio apaga: volta a valer o nome do agente. Número de QR pode ter o nome regravado pelo aparelho.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const corpoSchema = z.strictObject({ nome: z.string().trim().max(40) });
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "area_do_cliente" });
  if (!authz.ok) return authz.response;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return fail("not_found", "Número não encontrado.", 404, { requestId });
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Nome inválido (até 40 caracteres).", 422, { requestId });

  // Service role: a organização vem da sessão (requireRole), nunca do corpo.
  const admin = createAdminClient();
  const { data: linha } = await admin
    .from("channel_sessions")
    .select("id, metadata")
    .eq("id", id)
    .eq("organization_id", authz.org.orgId)
    .is("archived_at", null)
    .maybeSingle();
  if (!linha) return fail("not_found", "Número não encontrado.", 404, { requestId });
  const metadata = { ...(((linha as { metadata: Record<string, unknown> | null }).metadata ?? {}) as Record<string, unknown>) };
  if (corpo.data.nome) metadata.nome_no_perfil = corpo.data.nome;
  else delete metadata.nome_no_perfil;
  const { error } = await admin.from("channel_sessions").update({ metadata }).eq("id", id).eq("organization_id", authz.org.orgId);
  if (error) return fail("internal_error", error.message, 500, { requestId });

  void audit({
    action: "area.guia_renomeada",
    actorUserId: authz.user.id,
    organizationId: authz.org.orgId,
    resourceType: "channel_session",
    resourceId: id,
    requestId,
    metadata: { nome: corpo.data.nome || null },
  });
  return ok({ id, nome: corpo.data.nome || null }, { requestId });
}
