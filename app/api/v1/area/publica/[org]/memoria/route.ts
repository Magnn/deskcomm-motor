/**
 * /api/v1/area/publica/[org]/memoria — O QUE A GUIA LEMBRA DE VOCÊ.
 *
 * POST { o_que }: esquece de verdade uma parte do que a guia guarda dela (`esquecerNaMemoria`): as palavras do que está
 * pesando, os sinais ou as anotações e o resumo da conversa. Organização e contato vêm da sessão, nunca do corpo. Fica
 * o rastro `memoria_esquecida` (o QUE ela mandou esquecer, nunca o conteúdo).
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { registrarEvento } from "@/lib/area-do-cliente/eventos";
import { NAO_ENCONTRADA, contextoDaArea } from "@/lib/area-do-cliente/http";
import { O_QUE_ESQUECER, esquecerNaMemoria } from "@/lib/area-do-cliente/memoria";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };
const ERRO = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });
const corpo = z.strictObject({ o_que: z.enum(O_QUE_ESQUECER) });

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  if (!ctx.sessao) return ERRO(401, "unauthenticated", "Entre na sua área.");
  const { admin } = ctx;
  const orgId = ctx.org.id;
  const contactId = ctx.sessao.contactId;

  const limite = await checkRateLimit(`area:memoria:${contactId}`, 10, 3600);
  if (!limite.allowed) return ERRO(429, "rate_limited", "Muitos pedidos seguidos. Tente mais tarde.");

  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return ERRO(422, "validation_failed", "Escolha o que esquecer.");

  let mudou: boolean;
  try {
    mudou = await esquecerNaMemoria(admin, orgId, contactId, lido.data.o_que);
  } catch (err) {
    logger.warn("[area] memória não esquecida", { organization_id: orgId, o_que: lido.data.o_que, motivo: err instanceof Error ? err.message.slice(0, 160) : String(err) });
    return ERRO(500, "internal_error", "Não foi possível agora. Tente de novo.");
  }
  if (mudou) {
    await registrarEvento(admin, { organizationId: orgId, contactId, tipo: "memoria_esquecida", sessaoId: ctx.sessao.sessaoId ?? null, props: { o_que: lido.data.o_que } });
  }
  return NextResponse.json({ data: { esquecido: lido.data.o_que, mudou } }, { headers: { "Cache-Control": "no-store" } });
}
