/**
 * A PUBLICAÇÃO NA META — só as chamadas à Graph API, sem banco (`motor.ts` decide o que chamar).
 *
 * Tudo sai com o token da PÁGINA (o mesmo do Messenger). Pede `pages_manage_posts` (Facebook) e
 * `instagram_content_publish` (Instagram) no login da página; sem elas a Meta responde #200 e o erro aparece na
 * publicação, com a mensagem da Meta.
 *
 * Facebook: post com texto (`/feed`), foto (`/photos`) ou vídeo (`/videos`); Reels e Story de vídeo em três passos
 * (`/video_reels` ou `/video_stories`: start → envio pelo endereço do arquivo → finish); Story de foto = foto não
 * publicada + `/photo_stories`.
 * Instagram: cria o contêiner (`/media`), espera ficar FINISHED (vídeo leva minutos) e publica (`/media_publish`).
 */
import { graphVersion } from "@/lib/graph-version";

import type { Formato, TipoDeMidia } from "@/lib/publicacoes/regras";

const GRAPH = "https://graph.facebook.com";
const RUPLOAD = "https://rupload.facebook.com/video-upload";
const TETO_MS = 60_000;

export type Fetch = typeof fetch;

export class GraphError extends Error {
  constructor(public readonly status: number, public readonly detalhe: string) {
    super(detalhe);
  }
}

async function chamar(f: Fetch, metodo: "GET" | "POST", caminho: string, token: string, campos: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const url = `${GRAPH}/${graphVersion()}/${caminho}`;
  const corpo = new URLSearchParams({ ...campos, access_token: token });
  const res = await f(metodo === "GET" ? `${url}?${corpo.toString()}` : url, {
    method: metodo,
    ...(metodo === "POST" ? { body: corpo, headers: { "Content-Type": "application/x-www-form-urlencoded" } } : {}),
    signal: AbortSignal.timeout(TETO_MS),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string; code?: number } };
  if (!res.ok || j.error) throw new GraphError(res.status, j.error?.message ?? `HTTP ${res.status}`);
  return j;
}

const texto = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "");

export interface Midia {
  tipo: TipoDeMidia;
  url: string;
}

/** Vídeo pelo endereço em três passos (Reels ou Story do Facebook). */
async function videoEmTresPassos(f: Fetch, pageId: string, token: string, borda: "video_reels" | "video_stories", url: string, descricao: string): Promise<string> {
  const inicio = await chamar(f, "POST", `${pageId}/${borda}`, token, { upload_phase: "start" });
  const videoId = texto(inicio.video_id);
  if (!videoId) throw new GraphError(0, "a Meta não devolveu o vídeo");
  const envio = await f(`${RUPLOAD}/${graphVersion()}/${videoId}`, {
    method: "POST",
    headers: { Authorization: `OAuth ${token}`, file_url: url },
    signal: AbortSignal.timeout(TETO_MS),
  });
  if (!envio.ok) throw new GraphError(envio.status, `o envio do vídeo falhou (HTTP ${envio.status})`);
  const fim = await chamar(f, "POST", `${pageId}/${borda}`, token, {
    upload_phase: "finish",
    video_id: videoId,
    ...(borda === "video_reels" ? { video_state: "PUBLISHED", description: descricao } : {}),
  });
  return texto(fim.post_id) || videoId;
}

/** Publica no Facebook e devolve o id do que saiu. */
export async function publicarNoFacebook(f: Fetch, e: { pageId: string; token: string; formato: Formato; texto: string; midia: Midia | null }): Promise<string> {
  const { pageId, token, formato, midia } = e;
  if (formato === "reels") return videoEmTresPassos(f, pageId, token, "video_reels", midia!.url, e.texto);
  if (formato === "story") {
    if (midia!.tipo === "video") return videoEmTresPassos(f, pageId, token, "video_stories", midia!.url, "");
    const foto = await chamar(f, "POST", `${pageId}/photos`, token, { url: midia!.url, published: "false" });
    const story = await chamar(f, "POST", `${pageId}/photo_stories`, token, { photo_id: texto(foto.id) });
    return texto(story.post_id) || texto(foto.id);
  }
  if (!midia) return texto((await chamar(f, "POST", `${pageId}/feed`, token, { message: e.texto })).id);
  if (midia.tipo === "imagem") {
    const r = await chamar(f, "POST", `${pageId}/photos`, token, { url: midia.url, message: e.texto });
    return texto(r.post_id) || texto(r.id);
  }
  return texto((await chamar(f, "POST", `${pageId}/videos`, token, { file_url: midia.url, description: e.texto })).id);
}

/** Cria o contêiner do Instagram (o primeiro passo). */
export async function conteinerNoInstagram(f: Fetch, e: { igId: string; token: string; formato: Formato; texto: string; midia: Midia }): Promise<string> {
  const { formato, midia } = e;
  const campos: Record<string, string> =
    formato === "story"
      ? { media_type: "STORIES", ...(midia.tipo === "video" ? { video_url: midia.url } : { image_url: midia.url }) }
      : midia.tipo === "video"
        ? { media_type: "REELS", video_url: midia.url, caption: e.texto }
        : { image_url: midia.url, caption: e.texto };
  return texto((await chamar(f, "POST", `${e.igId}/media`, e.token, campos)).id);
}

/** FINISHED (pode publicar), IN_PROGRESS, ERROR, EXPIRED ou PUBLISHED. */
export async function estadoDoConteiner(f: Fetch, container: string, token: string): Promise<{ estado: string; detalhe: string }> {
  const r = await chamar(f, "GET", container, token, { fields: "status_code,status" });
  return { estado: texto(r.status_code), detalhe: texto(r.status) };
}

/** Publica o contêiner pronto e devolve o id e o link do post. */
export async function publicarConteiner(f: Fetch, e: { igId: string; token: string; container: string }): Promise<{ id: string; link: string | null }> {
  const r = await chamar(f, "POST", `${e.igId}/media_publish`, e.token, { creation_id: e.container });
  const id = texto(r.id);
  const link = await chamar(f, "GET", id, e.token, { fields: "permalink" })
    .then((x) => texto(x.permalink) || null)
    .catch(() => null);
  return { id, link };
}
