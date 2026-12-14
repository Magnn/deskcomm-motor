/**
 * GET /api/v1/area/publica/[org]/google — o botão "Entrar com Google" da área do cliente.
 *
 * Manda o navegador para o Google com um `state` assinado e grava o nonce num cookie (o retorno só vale no mesmo
 * navegador). Sem o app OAuth da área configurado, volta para a tela de entrar. Ver `lib/area-do-cliente/google.ts`.
 */
import { NextResponse, type NextRequest } from "next/server";

import { appDoGoogleDaArea, caminhoDoRetorno, cookieDoNonce, emitirEstado, urlDeConsentimento, VALIDADE_DO_ESTADO_MS } from "@/lib/area-do-cliente/google";
import { NAO_ENCONTRADA, contextoDaArea, dentroDoLimite, irPara, origemPublicaDaArea, paginaSimples } from "@/lib/area-do-cliente/http";
import { caminhoPublicoDaArea } from "@/lib/area-do-cliente/vocabulario";
import { cookieSecure } from "@/lib/supabase/cookie-secure";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  if (!(await dentroDoLimite(req, "google", 20))) return paginaSimples(429, "Muitas tentativas", "Espere um minuto e tente de novo.");
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { org } = ctx;
  const app = appDoGoogleDaArea(env);
  if (!app) return irPara(caminhoPublicoDaArea(org.slug, org.config.apelido));

  const { estado, nonce } = emitirEstado(org.slug, { segredo: env.INTERNAL_SECRET, agora: new Date() });
  const redirectUri = `${origemPublicaDaArea(req, org.config.dominio)}${caminhoDoRetorno(org.slug)}`;
  const resposta = NextResponse.redirect(urlDeConsentimento(app, { redirectUri, estado }), 303);
  resposta.cookies.set(cookieDoNonce(org.slug), nonce, {
    httpOnly: true,
    secure: cookieSecure(),
    // `lax`: o retorno vem do Google (outro site) por navegação de topo, e o cookie precisa viajar nela.
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(VALIDADE_DO_ESTADO_MS / 1000),
  });
  return resposta;
}
