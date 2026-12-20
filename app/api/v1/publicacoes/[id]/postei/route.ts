/**
 * POST /api/v1/publicacoes/[id]/postei (agent+) — a pessoa postou no Kwai à mão e marca como feito.
 *
 * O Kwai não tem API de postagem: na hora marcada o cron deixa a conta em `manual: "pendente"` e a publicação em
 * `a_postar`. Aqui a conta vira `id: "manual"` (com o link, se a pessoa colou) e o status é recalculado pelas
 * mesmas regras do cron (`statusFinal`).
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { statusFinal, type ResultadoDaConta } from "@/lib/publicacoes/regras";
import { COLUNAS_DA_PUBLICACAO, type LinhaDaPublicacao } from "@/lib/publicacoes/servidor";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const corpo = z.object({
  conta: z.string().uuid(),
  link: z.string().trim().max(2048).regex(/^https:\/\/\S+$/, "O link precisa começar com https://.").nullable().default(null),
});

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const { id } = await params;
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Pedido inválido.", 422, { requestId });
  const admin = createAdminClient();
  const { data: atual, error } = await admin
    .from("publicacoes")
    .select(COLUNAS_DA_PUBLICACAO)
    .eq("organization_id", authz.org.orgId)
    .eq("id", id)
    .maybeSingle();
  if (error) return fail("internal_error", error.message, 500, { requestId });
  const p = atual as LinhaDaPublicacao | null;
  const r = p?.resultado[lido.data.conta] as ResultadoDaConta | undefined;
  if (!p || r?.manual !== "pendente") return fail("state_conflict", "Esta conta não está esperando você postar.", 409, { requestId });

  const resultado = { ...(p.resultado as Record<string, ResultadoDaConta>), [lido.data.conta]: { rede: r.rede, id: "manual", link: lido.data.link } };
  const status = statusFinal(p.contas, resultado);
  // Só grava se ninguém mexeu entre a leitura e aqui (dois toques em "postei" não se sobrepõem).
  const { data: gravado, error: erroAoGravar } = await admin
    .from("publicacoes")
    .update({ resultado, status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("updated_at", p.updated_at)
    .select(COLUNAS_DA_PUBLICACAO);
  if (erroAoGravar) return fail("internal_error", erroAoGravar.message, 500, { requestId });
  if ((gravado ?? []).length === 0) return fail("state_conflict", "A publicação mudou agora: abra de novo.", 409, { requestId });
  await audit({
    action: "publicacao.postada_a_mao",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "publicacao",
    resourceId: id,
    requestId,
    metadata: { rede: r.rede, status, com_link: !!lido.data.link },
  });
  return ok({ publicacao: gravado![0] }, { requestId });
}
