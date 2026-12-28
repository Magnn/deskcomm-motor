/**
 * GET /api/v1/pinterest/oauth/start (admin) — manda o navegador ao consentimento do Pinterest, com o `state`
 * assinado que diz qual organização está conectando. É navegação, não chamada de API: a volta cai em
 * `…/oauth/callback`, e sem app configurado a pessoa volta ao calendário com o motivo.
 */
import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { requireRole } from "@/lib/auth/require-role";
import { urlDeAutorizacao } from "@/lib/channels/pinterest/api";
import { appDoPinterest, emitirEstadoDoPinterest } from "@/lib/channels/pinterest/app";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const auth = await requireRole("admin", { requestId, resource: "contas_de_publicacao" });
  if (!auth.ok) return auth.response;

  const app = appDoPinterest();
  if (!app) return NextResponse.redirect(new URL("/app/publicacoes?erro=pinterest_nao_configurado", env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"));

  const state = emitirEstadoDoPinterest({ organizationId: auth.org.orgId, userId: auth.user.id }, { segredo: env.INTERNAL_SECRET, agora: new Date() });
  return new Response(null, { status: 302, headers: { Location: urlDeAutorizacao(app, state), "Cache-Control": "no-store" } });
}
