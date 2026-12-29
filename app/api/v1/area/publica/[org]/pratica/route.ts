/**
 * POST /api/v1/area/publica/[org]/pratica — a cliente terminou a prática guiada da Travessia (sem corpo útil), ou
 * escolheu a palavra que leva (`{ palavra }`). Uma estrela por dia; repetir não soma. Exige a sessão da área e que a
 * Travessia esteja aberta para ela: para as outras responde 404, como a página.
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { PALAVRAS } from "@/lib/area-do-cliente/estrela";
import { guardarPratica, podeAbrirATravessia } from "@/lib/area-do-cliente/estrela-servidor";
import { NAO_ENCONTRADA, contextoDaArea } from "@/lib/area-do-cliente/http";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const corpo = z.strictObject({ palavra: z.enum(PALAVRAS).optional() });
type Ctx = { params: Promise<{ org: string }> };

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const ctx = await contextoDaArea(req, (await params).org);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return NextResponse.json({ error: { code: "unauthenticated", message: "Entre na sua área." } }, { status: 401 });
  if (!podeAbrirATravessia(org.config, sessao.contactId)) return NAO_ENCONTRADA();
  const limite = await checkRateLimit(`area:pratica:${sessao.sessaoId}`, 20, 60);
  if (!limite.allowed) return NextResponse.json({ error: { code: "rate_limited", message: "Espere um instante e tente de novo." } }, { status: 429 });
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ error: { code: "validation_failed", message: "Palavra inválida." } }, { status: 422 });
  try {
    const mao = await guardarPratica({ admin, org, contactId: sessao.contactId, sessaoId: sessao.sessaoId }, lido.data.palavra ?? null);
    return NextResponse.json({ data: mao }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    logger.error("[area.pratica] não guardada", { organization_id: org.id, motivo: (err instanceof Error ? err.message : String(err)).slice(0, 200) });
    return NextResponse.json({ error: { code: "internal_error", message: "Não consegui guardar agora." } }, { status: 500 });
  }
}
