/**
 * GET /c/[org]/carta/[numero]?v=<versão> — a foto de uma carta do baralho, leve e guardável.
 *
 * As telas mostravam a carta pelo link assinado do Storage, que muda a cada visita: o navegador nunca reaproveitava
 * e baixava o JPEG inteiro (120–180 KB) de novo — no 4G fraco, a carta do dia era o que a tela Hoje mais esperava.
 * Aqui o endereço é fixo por versão do arquivo (`versoesDasCartas`), então o navegador guarda a carta, e o WebP tem
 * cerca de um terço do peso. O arquivo original continua o mesmo: é ele que a conversa do WhatsApp manda.
 *
 * Só com a sessão da área, como as telas que mostram as cartas; e com teto por IP, porque cada pedido converte.
 * Não há filtro pelo contato: a carta é do baralho da EMPRESA, a mesma para toda cliente — o número na URL não é
 * recurso de ninguém (a vitrine mostra as mesmas cartas a todas).
 */
import type { NextRequest } from "next/server";
import sharp from "sharp";

import { NAO_ENCONTRADA, contextoDaArea, dentroDoLimite } from "@/lib/area-do-cliente/http";
import { BUCKET_DAS_FOTOS } from "@/lib/catalogo/fotos";
import { caminhoDaCarta } from "@/lib/leitura/imagens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A carta mais larga que alguma tela mostra (os arquivos do baralho têm 500 px). */
const LARGURA = 500;
/** Uma visita nova pede até ~22 cartas; a rede de celular põe muita gente atrás do mesmo IP. */
const PEDIDOS_POR_MINUTO = 300;

type Ctx = { params: Promise<{ org: string; numero: string }> };

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug, numero } = await params;
  if (!/^\d{1,3}$/.test(numero)) return NAO_ENCONTRADA();
  if (!(await dentroDoLimite(req, "carta", PEDIDOS_POR_MINUTO))) {
    return new Response("muitos pedidos", { status: 429, headers: { "Retry-After": "60" } });
  }
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return new Response("entre na sua área", { status: 401 });

  // shortcut: converte a cada primeira visita (sem cache no servidor) — ok com centenas de clientes/dia; com milhares,
  // guardar o WebP no Storage por versão.
  const { data } = await admin.storage.from(BUCKET_DAS_FOTOS).download(caminhoDaCarta(org.id, Number(numero)));
  if (!data) return NAO_ENCONTRADA();
  const webp = await sharp(Buffer.from(await data.arrayBuffer()))
    .rotate()
    .resize({ width: LARGURA, withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();
  // Com a versão no endereço, o que ele entrega nunca muda (baralho novo = versão nova): guardar de vez.
  const cache = req.nextUrl.searchParams.has("v") ? "private, max-age=31536000, immutable" : "private, max-age=3600";
  return new Response(new Uint8Array(webp), { headers: { "Content-Type": "image/webp", "Cache-Control": cache } });
}
