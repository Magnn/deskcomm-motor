/**
 * POST /api/v1/area/publica/[org]/mao/[id]/outra — a foto da OUTRA mão, para quem comprou "As duas mãos"
 * (migration 1004). Corpo `multipart/form-data` com `foto`, como a primeira foto.
 *
 * Só depois de pago, e uma vez: a leitura das duas mãos é gravada com `outra_mao is null`. Foto que não mostra a
 * palma, ou IA fora do ar, não gasta o adicional. Não conta no limite de fotos por dia (é uma foto já paga), mas
 * tem o seu limite por tempo: cada tentativa é uma chamada de visão.
 */
import { NextResponse, type NextRequest } from "next/server";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { primeiroNome } from "@/lib/area-do-cliente/dados";
import { NAO_ENCONTRADA, contextoDaArea } from "@/lib/area-do-cliente/http";
import { TETO_DA_FOTO_BYTES, TIPOS_DA_FOTO } from "@/lib/area-do-cliente/mao";
import { lerOutraFotoDaMao, respostaDaEntrega } from "@/lib/area-do-cliente/mao-servidor";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Ctx = { params: Promise<{ org: string; id: string }> };
const ERRO = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug, id } = await params;
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return ERRO(401, "unauthenticated", "Entre na sua área.");
  if (!UUID.test(id)) return NAO_ENCONTRADA();
  const limite = await checkRateLimit(`area:mao-outra:${sessao.contactId}`, 5, 600);
  if (!limite.allowed) return ERRO(429, "rate_limited", "Muitas fotos seguidas. Espere alguns minutos.");

  const form = await req.formData().catch(() => null);
  const foto = form?.get("foto");
  if (!(foto instanceof Blob) || !TIPOS_DA_FOTO.has(foto.type) || foto.size === 0 || foto.size > TETO_DA_FOTO_BYTES) {
    return ERRO(422, "foto_recusada", "Mande uma foto da palma da mão (JPG ou PNG).");
  }
  const { data: contato } = await admin
    .from("contacts")
    .select("name, display_name")
    .eq("id", sessao.contactId)
    .eq("organization_id", org.id)
    .maybeSingle();
  const r = await lerOutraFotoDaMao(admin, { id: org.id, nome: org.nome, titulo: org.config.titulo ?? "" }, {
    contactId: sessao.contactId,
    sessaoId: sessao.sessaoId,
    id,
    primeiroNome: primeiroNome(nomeDoContato((contato ?? {}) as { name: string | null; display_name: string | null })),
    foto: Buffer.from(await foto.arrayBuffer()),
    mime: foto.type,
  });
  return respostaDaEntrega(r);
}
