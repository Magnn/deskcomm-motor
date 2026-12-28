/**
 * POST /api/v1/publicacoes/contas (manager+) — adiciona uma conta do Kwai ao calendário (migration 0995).
 *
 * O Kwai não tem API de postagem: a conta é só o nome/@ que aparece no calendário, e na hora marcada o post vira
 * lembrete para postar à mão. O Pinterest NÃO entra por aqui — ele conecta pelo consentimento
 * (`/api/v1/pinterest/oauth/start`), que é o que traz o token.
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

const corpo = z.object({ rede: z.literal("kwai"), nome: z.string().trim().min(1, "Escreva o nome ou o @ da conta.").max(200) });

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "contas_de_publicacao" });
  if (!authz.ok) return authz.response;
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Conta inválida.", 422, { requestId });
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("contas_de_publicacao")
    .insert({ organization_id: authz.org.orgId, rede: "kwai", ref: lido.data.nome, nome: lido.data.nome, conectado_por: authz.user.id })
    .select("id, rede, nome, foto")
    .single();
  if (error?.code === "23505") return fail("state_conflict", "Essa conta do Kwai já está no calendário.", 409, { requestId });
  if (error) return fail("internal_error", error.message, 500, { requestId });
  await audit({
    action: "publicacao.conta_conectada",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "conta_de_publicacao",
    resourceId: (data as { id: string }).id,
    requestId,
    metadata: { rede: "kwai" },
  });
  return ok({ conta: data }, { requestId });
}
