/**
 * O ARQUIVO DO VÍDEO de um anúncio da própria conta, para o raio-x (`lib/criativos/raio-x.ts`).
 *
 * Medido na conta da Cigana em 21/12/2026: o token de leitura de anúncios lê o `video_id` e a duração, mas a Graph
 * devolve o vídeo SEM `source`; o arquivo pertence à Página que publicou o anúncio, e só o token dessa Página o
 * entrega. Por isso quem chama passa como obter o token da Página — a conexão da Página mora em `lib/channels`.
 */
import { montarUrl } from "@/lib/plataformas-de-anuncio/meta/insights";

export type ArquivoDoVideo =
  | { ok: true; buffer: Buffer; duracao: number | null; videoId: string }
  | { ok: false; motivo: "sem_video" | "pagina_nao_conectada" | "sem_arquivo" | "grande_demais" | "falha_ao_baixar" };

async function lerGraph<T>(caminho: string, campos: string, token: string): Promise<(T & { error?: { message?: string } }) | null> {
  try {
    const r = await fetch(montarUrl(caminho, { fields: campos, access_token: token }), { signal: AbortSignal.timeout(20_000) });
    return (await r.json()) as T & { error?: { message?: string } };
  } catch {
    return null;
  }
}

export async function arquivoDoVideoDoAnuncio(
  tokenDosAnuncios: string,
  adId: string,
  tokenDaPagina: (pageId: string) => Promise<string | null>,
  bytesMaximos: number,
): Promise<ArquivoDoVideo> {
  const anuncio = await lerGraph<{ creative?: { video_id?: string; object_story_spec?: { page_id?: string; video_data?: { video_id?: string } } } }>(
    adId,
    "creative{video_id,object_story_spec{page_id,video_data{video_id}}}",
    tokenDosAnuncios,
  );
  const videoId = anuncio?.creative?.video_id ?? anuncio?.creative?.object_story_spec?.video_data?.video_id;
  if (!videoId) return { ok: false, motivo: "sem_video" };

  const dono = await lerGraph<{ from?: { id?: string } }>(videoId, "from", tokenDosAnuncios);
  const pageId = dono?.from?.id ?? anuncio?.creative?.object_story_spec?.page_id;
  const token = pageId ? await tokenDaPagina(pageId) : null;
  if (!token) return { ok: false, motivo: "pagina_nao_conectada" };

  const video = await lerGraph<{ source?: string; length?: number }>(videoId, "source,length", token);
  if (!video?.source) return { ok: false, motivo: "sem_arquivo" };
  try {
    const r = await fetch(video.source, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) return { ok: false, motivo: "falha_ao_baixar" };
    if (Number(r.headers.get("content-length") ?? 0) > bytesMaximos) return { ok: false, motivo: "grande_demais" };
    const buffer = Buffer.from(await r.arrayBuffer());
    if (buffer.byteLength > bytesMaximos) return { ok: false, motivo: "grande_demais" };
    return { ok: true, buffer, duracao: typeof video.length === "number" ? video.length : null, videoId };
  } catch {
    return { ok: false, motivo: "falha_ao_baixar" };
  }
}

/** O que dizer à pessoa quando o vídeo não veio. Pura. */
export function motivoEmPortugues(motivo: Exclude<ArquivoDoVideo, { ok: true }>["motivo"]): string {
  switch (motivo) {
    case "sem_video":
      return "Este anúncio não tem vídeo.";
    case "pagina_nao_conectada":
      return "A Página que publicou este anúncio não está conectada. Conecte-a em Canais › Messenger para o raio-x baixar o vídeo.";
    case "sem_arquivo":
      return "A Meta não entregou o arquivo deste vídeo. Reconecte a Página e tente de novo.";
    case "grande_demais":
      return "O vídeo é grande demais para o raio-x.";
    case "falha_ao_baixar":
      return "Não deu para baixar o vídeo agora. Tente de novo em alguns minutos.";
  }
}
