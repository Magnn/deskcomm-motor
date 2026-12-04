/**
 * POST /api/v1/messages/:id/reagir  body: { emoji }
 *
 * A Central reage a uma mensagem da conversa, como no WhatsApp (04/12/2026). Quem envia e grava é
 * `lib/messaging/reacao.ts` — o mesmo caminho da agente. Canal sem reação responde 409.
 */
import { requireSupportWrite } from "@/lib/impersonate/support";
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { reagir } from "@/lib/messaging/reacao";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const corpoSchema = z.object({ emoji: z.string().min(1).max(16) }).strict();

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const { id } = await ctx.params;
  if (!UUID_RX.test(id)) return fail("invalid_request", "id inválido.", 400, { requestId });

  const authz = await requireRole("agent", { requestId, resource: "conversations" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const { user, org } = authz;

  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", t("Emoji inválido."), 422, { requestId });

  // Lida pelo cliente da sessão (RLS): só reage quem enxerga a conversa.
  const supabase = await createClient();
  const { data: msg } = await supabase
    .from("messages")
    .select("id, conversation_id")
    .eq("id", id)
    .eq("organization_id", org.orgId)
    .maybeSingle();
  if (!msg) return fail("not_found", t("Mensagem não encontrada."), 404, { requestId });

  let r;
  try {
    r = await reagir(createAdminClient(), {
      organizationId: org.orgId,
      conversationId: msg.conversation_id as string,
      messageId: id,
      emoji: corpo.data.emoji,
      sentVia: "user",
      userId: user.id,
    });
  } catch {
    return fail("upstream_error", t("O canal recusou a reação."), 502, { requestId });
  }
  if (!r.ok) {
    if (r.motivo === "emoji_invalido") return fail("validation_failed", t("Emoji inválido."), 422, { requestId });
    if (r.motivo === "canal_sem_reacao") return fail("state_conflict", t("Este canal não aceita reação."), 409, { requestId });
    if (r.motivo === "canal_fora_do_ar") return fail("state_conflict", t("O número desta conversa está fora do ar."), 409, { requestId });
    if (r.motivo === "gravacao") return fail("internal_error", "Erro ao gravar a reação.", 500, { requestId });
    return fail("not_found", t("Mensagem não encontrada."), 404, { requestId });
  }

  await audit({
    action: "message.reaction_sent",
    actorUserId: user.id,
    organizationId: org.orgId,
    resourceType: "message",
    resourceId: id,
    requestId,
    metadata: { conversation_id: msg.conversation_id, emoji: corpo.data.emoji },
  });

  return ok({ id: r.messageId }, { requestId });
}
