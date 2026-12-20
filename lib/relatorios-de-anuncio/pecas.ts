/**
 * PEÇAS — juntar os anúncios que usam o mesmo criativo, para o relatório falar da PEÇA e não de cada
 * cópia dela.
 *
 * Por que pela imagem, e não pelo id: cada anúncio sobe uma cópia própria do vídeo e do criativo. Medido
 * em 14/12/2026 numa conta eleitoral: 117 anúncios, nenhum id de vídeo nem URL de miniatura repetido, e
 * eram 11 peças. O que funcionou foi o dHash da miniatura (diferença 0 entre cópias da mesma peça, 110
 * entre peças diferentes, em 64 bits).
 *
 * Duas camadas, na ordem: mesmo id de criativo junta sem olhar imagem; depois, miniaturas com até
 * `LIMIAR_PADRAO` bits de diferença juntam. Anúncio sem miniatura lida fica sozinho — melhor uma peça a
 * mais no relatório que duas peças diferentes somadas.
 */
import sharp from "sharp";

import { logger } from "@/lib/logger";

/** Bits de diferença (de 64) que ainda contam como a mesma imagem: recompressão, não outra peça. */
export const LIMIAR_PADRAO = 6;

export interface ItemDaPeca {
  adId: string;
  criativoId: string | null;
  hash: bigint | null;
}

export function distancia(a: bigint, b: bigint): number {
  let x = a ^ b;
  let bits = 0;
  while (x > 0n) {
    bits += Number(x & 1n);
    x >>= 1n;
  }
  return bits;
}

/** `adId → id da peça` (o primeiro anúncio do grupo, na ordem recebida). Puro. */
export function agruparEmPecas(itens: readonly ItemDaPeca[], limiar = LIMIAR_PADRAO): Map<string, string> {
  const pai = new Map<string, string>();
  const raiz = (id: string): string => {
    let r = id;
    while (pai.get(r) !== r) r = pai.get(r)!;
    pai.set(id, r);
    return r;
  };
  const unir = (a: string, b: string): void => {
    const ra = raiz(a);
    const rb = raiz(b);
    if (ra !== rb) pai.set(rb, ra);
  };
  for (const i of itens) pai.set(i.adId, i.adId);

  const porCriativo = new Map<string, string>();
  for (const i of itens) {
    if (!i.criativoId) continue;
    const primeiro = porCriativo.get(i.criativoId);
    if (primeiro) unir(primeiro, i.adId);
    else porCriativo.set(i.criativoId, i.adId);
  }

  const comHash = itens.filter((i): i is ItemDaPeca & { hash: bigint } => i.hash !== null);
  for (let a = 0; a < comHash.length; a++) {
    for (let b = a + 1; b < comHash.length; b++) {
      if (distancia(comHash[a]!.hash, comHash[b]!.hash) <= limiar) unir(comHash[a]!.adId, comHash[b]!.adId);
    }
  }

  const grupos = new Map<string, string>();
  for (const i of itens) grupos.set(i.adId, raiz(i.adId));
  return grupos;
}

/** dHash de 64 bits: a imagem em 9×8 tons de cinza, cada bit diz se o pixel é mais claro que o vizinho. */
export async function dhash(imagem: Buffer): Promise<bigint> {
  const { data } = await sharp(imagem).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  let hash = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      hash = (hash << 1n) | (data[y * 9 + x]! > data[y * 9 + x + 1]! ? 1n : 0n);
    }
  }
  return hash;
}

/**
 * Só o CDN da própria plataforma: a URL vem da resposta da Meta, mas o servidor busca o que ela
 * apontar — e buscar endereço arbitrário de dentro do servidor é a porta de SSRF.
 */
const HOSTS_DA_PLATAFORMA = [/\.fbcdn\.net$/, /\.cdninstagram\.com$/, /(^|\.)facebook\.com$/];

export function urlDaPlataforma(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && HOSTS_DA_PLATAFORMA.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

const TETO_DE_BYTES = 2 * 1024 * 1024;
const EM_PARALELO = 6;
const TEMPO_LIMITE_MS = 8_000;

export interface ImagemLida {
  bytes: Buffer;
  /** Para o PDF: só PNG e JPEG entram. */
  formato: "png" | "jpg";
  hash: bigint;
}

async function baixar(url: string): Promise<ImagemLida | null> {
  if (!urlDaPlataforma(url)) return null;
  try {
    const resposta = await fetch(url, { signal: AbortSignal.timeout(TEMPO_LIMITE_MS), redirect: "error" });
    if (!resposta.ok) return null;
    const bytes = Buffer.from(await resposta.arrayBuffer());
    if (bytes.length === 0 || bytes.length > TETO_DE_BYTES) return null;
    // Normaliza para JPEG: a miniatura pode vir em WebP, que o PDF não desenha.
    const jpeg = await sharp(bytes).resize(360, 360, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    return { bytes: jpeg, formato: "jpg", hash: await dhash(bytes) };
  } catch {
    return null;
  }
}

/**
 * Baixa as imagens pedidas (`chave → url`), poucas por vez. Falha de uma imagem é ausência dela, nunca
 * falha do relatório. `teto` limita quantas são baixadas: conta com centenas de anúncios não vira
 * centenas de downloads.
 */
export async function baixarImagens(urls: ReadonlyMap<string, string>, teto = 300): Promise<Map<string, ImagemLida>> {
  const lidas = new Map<string, ImagemLida>();
  const fila = [...urls.entries()].slice(0, teto);
  let falhas = 0;
  const trabalhadores = Array.from({ length: Math.min(EM_PARALELO, fila.length) }, async () => {
    for (let item = fila.shift(); item !== undefined; item = fila.shift()) {
      const lida = await baixar(item[1]);
      if (lida) lidas.set(item[0], lida);
      else falhas += 1;
    }
  });
  await Promise.all(trabalhadores);
  if (falhas > 0) logger.warn("[relatorio.anuncios] imagens não lidas", { falhas, pedidas: Math.min(urls.size, teto) });
  return lidas;
}
