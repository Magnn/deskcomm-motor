/**
 * POST /api/v1/publico/descadastro/<token> — sair da lista de e-mail de
 * campanha (migration 0973). Dois chamadores, sem conta nenhuma:
 *  - o PROVEDOR de e-mail, pelo cabeçalho `List-Unsubscribe-Post` (RFC 8058):
 *    um POST sem cookie, que tem de descadastrar direto;
 *  - o botão da página `/descadastro/<token>`: o mesmo POST, que volta para a
 *    página já mostrando "pronto".
 * O direito vem do token assinado (`lib/campanhas/email.ts`), nunca de sessão.
 * GET não descadastra: robô de pré-visualização segue link, e um GET que
 * mudasse estado tiraria da lista quem nunca clicou.
 */
import type { NextRequest } from "next/server";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { descadastrarEmail } from "@/lib/campanhas/descadastro";
import { lerTokenDeDescadastro } from "@/lib/campanhas/email";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await ctx.params;
  const alvo = lerTokenDeDescadastro(token);
  if (!alvo) return new Response("link inválido", { status: 404 });

  const limite = await checkRateLimit(`descadastro:${alvo.contactId}`, 10, 3600);
  if (!limite.allowed) return new Response("muitas tentativas", { status: 429 });

  const doNavegador = (req.headers.get("accept") ?? "").includes("text/html");
  try {
    await descadastrarEmail(createAdminClient(), alvo, doNavegador ? "pagina" : "um_clique");
  } catch (err) {
    logger.warn("[descadastro] falhou", { motivo: err instanceof Error ? err.message : String(err) });
    return new Response("falhou", { status: 500 });
  }
  if (doNavegador) {
    return new Response(null, { status: 303, headers: { Location: `/descadastro/${token}?feito=1` } });
  }
  return new Response("ok", { status: 200 });
}
