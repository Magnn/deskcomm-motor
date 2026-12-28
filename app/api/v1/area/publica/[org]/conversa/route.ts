/**
 * POST /api/v1/area/publica/[org]/conversa — a primeira mensagem de quem chegou pelo anúncio que abre o chat do app
 * (`lib/area-do-cliente/entrada-pelo-anuncio.ts`). Sem sessão: nasce a ficha, a sessão do app e a conversa, e o cookie
 * volta na resposta. Com sessão (ela já escreveu antes, neste navegador): a mensagem entra como no chat de sempre.
 *
 * Público por desenho — é a porta de quem ainda não existe. Por isso: corpo validado, teto por IP para fichas novas,
 * e nada nasce sem uma mensagem de verdade.
 */
import { NextResponse, type NextRequest } from "next/server";

import { marcarChatVisto, receberDaArea } from "@/lib/area-do-cliente/chat";
import { abrirConversaPeloAnuncio, primeiraMensagemSchema } from "@/lib/area-do-cliente/entrada-pelo-anuncio";
import { NAO_ENCONTRADA, contextoDaArea, dentroDoLimite } from "@/lib/area-do-cliente/http";
import { nomeDoCookieDaArea, opcoesDoCookie } from "@/lib/area-do-cliente/sessao";
import { ipDoCliente } from "@/lib/http/ip-do-cliente";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };
const ERRO = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });
const SEM_CACHE = { "Cache-Control": "no-store" };

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  const lido = primeiraMensagemSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return ERRO(422, "validation_failed", "Escreva a sua mensagem (até 4.000 caracteres).");
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;

  if (sessao) {
    if (!(await dentroDoLimite(req, "anuncio-conversa-msg", 40, 600))) return ERRO(429, "rate_limited", "Muitas mensagens seguidas. Espere um pouquinho.");
    const r = await receberDaArea(admin, { orgId: org.id, contactId: sessao.contactId, nome: null, conteudo: { tipo: "texto", texto: lido.data.texto } });
    if (!r.ok) return ERRO(r.motivo === "sem_conversa" ? 409 : 500, r.motivo === "sem_conversa" ? "sem_conversa" : "internal_error", "Não foi possível enviar agora. Tente de novo.");
    await marcarChatVisto(admin, org.id, sessao.contactId, sessao.sessaoId);
    return NextResponse.json({ data: r.mensagem }, { headers: { ...SEM_CACHE, "x-area-sessao": "1" } });
  }

  // Ficha nova: uma rede de celular inteira sai pelo mesmo IP, então o teto é folgado — mas existe.
  if (!(await dentroDoLimite(req, "anuncio-conversa", 20, 3600))) return ERRO(429, "rate_limited", "Muitas conversas novas daqui. Tente de novo daqui a pouco.");
  const aberta = await abrirConversaPeloAnuncio(admin, org, {
    ...lido.data,
    ip: ipDoCliente(req.headers),
    ua: req.headers.get("user-agent"),
    pagina: req.headers.get("referer") ?? `${req.nextUrl.origin}/c/${org.slug}/conversa`,
  }).catch((err: unknown) => {
    logger.error("[area.anuncio] abertura falhou", { organization_id: org.id, erro: err instanceof Error ? err.message.slice(0, 160) : "desconhecido" });
    return { ok: false as const, motivo: "ficha" as const };
  });
  if (!aberta.ok && aberta.motivo === "ficha") return ERRO(500, "internal_error", "Não foi possível começar agora. Tente de novo.");
  const resposta = aberta.ok
    ? NextResponse.json({ data: aberta.mensagem }, { status: 201, headers: SEM_CACHE })
    : ERRO(aberta.motivo === "sem_conversa" ? 409 : 500, aberta.motivo === "sem_conversa" ? "sem_conversa" : "internal_error", "Não foi possível enviar agora. Tente de novo.");
  resposta.cookies.set(nomeDoCookieDaArea(org.slug), aberta.sessao.token, opcoesDoCookie(aberta.sessao.expira));
  // A página passa a usar o chat de sempre (o cookie é HttpOnly: ela não o enxerga).
  resposta.headers.set("x-area-sessao", "1");
  logger.info("[area.anuncio] conversa aberta pelo anúncio", { organization_id: org.id, ok: aberta.ok });
  return resposta;
}
