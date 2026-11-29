/**
 * /api/v1/channel-sessions/[id]/token-de-compras — token SÓ das compras do número oficial.
 *
 * GET    { configurado, conjunto }  — nunca devolve o token.
 * PUT    { token } — confere na Meta que o token alcança o conjunto de dados da conta do WhatsApp
 *        (lê ou cria) e só então guarda cifrado, junto do conjunto achado.
 * DELETE volta a usar o token do canal.
 *
 * Por que existe (29/11/2026): número de BM cliente envia pelo app do provedor, que só alcança o
 * conjunto da conta depois da análise da Meta; a compra ficava fora da mensageria. Um usuário do
 * sistema da PRÓPRIA BM alcança já. O envio de mensagens não muda.
 *
 * Só administrador. A sessão sai da organização autenticada, nunca do corpo.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { audit } from "@/lib/audit";
import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { CHANNEL_PROVIDER_META } from "@/lib/channels/capabilities";
import { conjuntoDeDadosDaConta } from "@/lib/channels/meta/conjunto-de-dados-da-conta";
import { TOKEN_DAS_COMPRAS } from "@/lib/conversoes/destino-de-mensageria";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptWebhookSecret } from "@/lib/webhooks/secrets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

const CONJUNTO = "conversions_dataset_id";
const CONTA = "conversions_dataset_conta";
const corpoSchema = z.object({ token: z.string().trim().min(20, "Cole o token inteiro.").max(1000) });

type Sessao = { id: string; meta_waba_id: string | null; metadata: Record<string, unknown> | null };

async function abrir(id: string, orgId: string, requestId: string) {
  if (!z.uuid().safeParse(id).success) {
    return { erro: fail("validation_failed", "Canal inválido.", 422, { requestId }) };
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("channel_sessions")
    .select("id, meta_waba_id, metadata")
    .eq("organization_id", orgId)
    .eq("id", id)
    .eq("provider", CHANNEL_PROVIDER_META)
    .is("archived_at", null)
    .maybeSingle();
  if (error) return { erro: fail("internal_error", "Não foi possível carregar o número.", 500, { requestId }) };
  const sessao = data as Sessao | null;
  if (!sessao?.meta_waba_id) return { erro: fail("not_found", "Número oficial não encontrado.", 404, { requestId }) };
  return { admin, sessao };
}

export async function GET(_req: NextRequest, { params }: Context): Promise<Response> {
  const requestId = randomUUID();
  const auth = await requireRole("admin", { requestId, resource: "channel_sessions" });
  if (!auth.ok) return auth.response;
  const aberto = await abrir((await params).id, auth.org.orgId, requestId);
  if (aberto.erro) return aberto.erro;
  const m = aberto.sessao.metadata ?? {};
  return ok(
    { configurado: typeof m[TOKEN_DAS_COMPRAS] === "string", conjunto: typeof m[CONJUNTO] === "string" ? m[CONJUNTO] : null },
    { requestId },
  );
}

export async function PUT(req: NextRequest, { params }: Context): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const auth = await requireRole("admin", { requestId, resource: "channel_sessions" });
  if (!auth.ok) return auth.response;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("validation_failed", parsed.error.issues[0]?.message ?? "Token inválido.", 422, { requestId });
  }
  const { id } = await params;
  const aberto = await abrir(id, auth.org.orgId, requestId);
  if (aberto.erro) return aberto.erro;
  const conta = aberto.sessao.meta_waba_id!;

  const conjunto = await conjuntoDeDadosDaConta(conta, parsed.data.token);
  if ("erro" in conjunto) {
    return fail(
      "invalid_request",
      `Este token não alcança o conjunto de dados da conta do WhatsApp (${conjunto.erro}). Gere-o num usuário do sistema da BM dona do número, com a conta do WhatsApp atribuída e a permissão whatsapp_business_manage_events.`,
      422,
      { requestId },
    );
  }
  const cifrado = await encryptWebhookSecret(aberto.admin, parsed.data.token);
  if (!cifrado) return fail("internal_error", "A cifra não está disponível nesta instalação; o token não foi guardado.", 500, { requestId });

  const { error } = await aberto.admin
    .from("channel_sessions")
    .update({ metadata: { ...(aberto.sessao.metadata ?? {}), [TOKEN_DAS_COMPRAS]: cifrado, [CONJUNTO]: conjunto.id, [CONTA]: conta } as never })
    .eq("organization_id", auth.org.orgId)
    .eq("id", id);
  if (error) return fail("internal_error", "Não foi possível guardar o token.", 500, { requestId });

  void audit({
    action: "channel.purchase_token_set", actorUserId: auth.user.id, organizationId: auth.org.orgId,
    resourceType: "channel_session", resourceId: id, requestId, metadata: { conjunto: conjunto.id },
  });
  return ok({ configurado: true, conjunto: conjunto.id }, { requestId });
}

export async function DELETE(_req: NextRequest, { params }: Context): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const auth = await requireRole("admin", { requestId, resource: "channel_sessions" });
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const aberto = await abrir(id, auth.org.orgId, requestId);
  if (aberto.erro) return aberto.erro;
  // O conjunto achado com o token próprio sai junto: o do canal pode não alcançá-lo, e a próxima venda pergunta de novo.
  const { [TOKEN_DAS_COMPRAS]: _t, [CONJUNTO]: _c, [CONTA]: _a, ...resto } = aberto.sessao.metadata ?? {};
  const { error } = await aberto.admin
    .from("channel_sessions")
    .update({ metadata: resto as never })
    .eq("organization_id", auth.org.orgId)
    .eq("id", id);
  if (error) return fail("internal_error", "Não foi possível remover o token.", 500, { requestId });
  void audit({
    action: "channel.purchase_token_removed", actorUserId: auth.user.id, organizationId: auth.org.orgId,
    resourceType: "channel_session", resourceId: id, requestId,
  });
  return ok({ configurado: false, conjunto: null }, { requestId });
}
