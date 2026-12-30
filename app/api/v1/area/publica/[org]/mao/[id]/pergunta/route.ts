/**
 * POST /api/v1/area/publica/[org]/mao/[id]/pergunta — a pergunta sobre a leitura, para quem comprou "Uma pergunta"
 * (migration 1004). Corpo `{ pergunta }`; a IA responde a partir da leitura dela, na hora.
 *
 * Só depois de pago, e uma vez: pergunta e resposta são gravadas juntas com `resposta is null`. IA fora do ar não
 * gasta o adicional.
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { primeiroNome } from "@/lib/area-do-cliente/dados";
import { NAO_ENCONTRADA, contextoDaArea } from "@/lib/area-do-cliente/http";
import { PERGUNTA_MAXIMA, perguntaValida } from "@/lib/area-do-cliente/mao";
import { respostaDaEntrega, responderPerguntaDaLeitura } from "@/lib/area-do-cliente/mao-servidor";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const corpo = z.strictObject({ pergunta: z.string().max(PERGUNTA_MAXIMA * 2) });
type Ctx = { params: Promise<{ org: string; id: string }> };
const ERRO = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug, id } = await params;
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return ERRO(401, "unauthenticated", "Entre na sua área.");
  if (!UUID.test(id)) return NAO_ENCONTRADA();
  const limite = await checkRateLimit(`area:mao-pergunta:${sessao.contactId}`, 5, 600);
  if (!limite.allowed) return ERRO(429, "rate_limited", "Muitas tentativas. Espere alguns minutos.");
  const lido = corpo.safeParse(await req.json().catch(() => null));
  const pergunta = lido.success ? perguntaValida(lido.data.pergunta) : null;
  if (!pergunta) return ERRO(422, "validation_failed", `Escreva a sua pergunta (até ${PERGUNTA_MAXIMA} letras).`);

  const { data: contato } = await admin
    .from("contacts")
    .select("name, display_name")
    .eq("id", sessao.contactId)
    .eq("organization_id", org.id)
    .maybeSingle();
  const r = await responderPerguntaDaLeitura(admin, { id: org.id, nome: org.nome, titulo: org.config.titulo ?? "" }, {
    contactId: sessao.contactId,
    sessaoId: sessao.sessaoId,
    id,
    primeiroNome: primeiroNome(nomeDoContato((contato ?? {}) as { name: string | null; display_name: string | null })),
    pergunta,
  });
  return respostaDaEntrega(r);
}
