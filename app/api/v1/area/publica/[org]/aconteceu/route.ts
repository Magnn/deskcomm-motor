/**
 * POST /api/v1/area/publica/[org]/aconteceu — a resposta do "Aconteceu?" (migration 0987).
 *
 * Corpo `{ compra_id, aconteceu, texto?, pode_mostrar? }`. A compra tem de ser dela; uma resposta por compra.
 * Nada é publicado aqui: a história autorizada espera a empresa na aba Depoimentos.
 */
import { NextResponse, type NextRequest } from "next/server";

import { NAO_ENCONTRADA, contextoDaArea, dentroDoLimite } from "@/lib/area-do-cliente/http";
import { respostaValida } from "@/lib/area-do-cliente/relatos";
import { gravarRelato } from "@/lib/area-do-cliente/relatos-servidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };
const ERRO = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  if (!(await dentroDoLimite(req, "aconteceu", 20))) return ERRO(429, "rate_limited", "Muitas tentativas. Espere um instante.");
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return ERRO(401, "unauthenticated", "Entre na sua área.");
  const resposta = respostaValida(await req.json().catch(() => null));
  if (!resposta) return ERRO(422, "validation_failed", "Resposta inválida.");

  const r = await gravarRelato(admin, org.id, sessao.contactId, resposta);
  if (r === "compra_nao_encontrada") return ERRO(404, "not_found", "Compra não encontrada.");
  if (r === "indisponivel") return ERRO(503, "unavailable", "Não deu para guardar agora. Tente de novo em instantes.");
  // "ja_respondida" é sucesso para quem tocou duas vezes.
  return NextResponse.json({ data: { ok: true } }, { headers: { "Cache-Control": "no-store" } });
}
