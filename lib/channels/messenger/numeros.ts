/**
 * OS NÚMEROS DOS POSTS NA META — só as chamadas à Graph API, sem banco (`lib/publicacoes/numeros.ts` guarda e compara).
 *
 * Lê TODOS os posts da conta do Instagram ligada à página, não só os que saíram pelo calendário. Curtidas e comentários
 * vêm com `instagram_basic`; o resto pede `instagram_manage_insights` no login da página — sem ela a Meta responde #10.
 * O que a Meta não mede vem `null`, nunca zero.
 */
import { graphVersion } from "@/lib/graph-version";

const GRAPH = "https://graph.facebook.com";
const TETO_MS = 20_000;

export interface NumerosDoPost {
  views: number | null;
  alcance: number | null;
  curtidas: number | null;
  comentarios: number | null;
  salvos: number | null;
  compartilhamentos: number | null;
  segundos_assistidos: number | null;
  /** A Meta recusou por falta de permissão na última leitura (e não por falta de dado). */
  sem_permissao?: true;
}

export interface PostDaConta {
  id: string;
  tipo: "reels" | "feed";
  legenda: string;
  link: string | null;
  publicadoEm: string;
  curtidas: number | null;
  comentarios: number | null;
}

type Fetch = typeof fetch;

export class NumerosError extends Error {
  constructor(public readonly codigo: number | null, mensagem: string) {
    super(mensagem);
    this.name = "NumerosError";
  }
  /** 10 e 200–299: falta permissão (a pessoa precisa reconectar a página). */
  get semPermissao(): boolean {
    return this.codigo === 10 || (this.codigo !== null && this.codigo >= 200 && this.codigo <= 299);
  }
}

async function ler(f: Fetch, caminho: string, token: string, campos: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await f(`${GRAPH}/${graphVersion()}/${caminho}?${new URLSearchParams(campos)}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TETO_MS),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string; code?: number } };
  if (!res.ok || j.error) throw new NumerosError(j.error?.code ?? null, j.error?.message ?? `HTTP ${res.status}`);
  return j;
}

const numero = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Os posts mais recentes da conta. Story fica de fora: some em 24 h e tem outra medida. */
export async function postsDaConta(f: Fetch, igId: string, token: string, quantos = 50): Promise<PostDaConta[]> {
  const r = await ler(f, `${igId}/media`, token, {
    fields: "id,caption,media_product_type,permalink,timestamp,like_count,comments_count",
    limit: String(quantos),
  });
  return ((r.data ?? []) as Record<string, unknown>[])
    .filter((m) => typeof m.id === "string" && typeof m.timestamp === "string" && (m.media_product_type === "REELS" || m.media_product_type === "FEED"))
    .map((m) => ({
      id: m.id as string,
      tipo: m.media_product_type === "REELS" ? ("reels" as const) : ("feed" as const),
      legenda: typeof m.caption === "string" ? [...m.caption].slice(0, 2200).join("") : "",
      link: typeof m.permalink === "string" ? m.permalink : null,
      publicadoEm: new Date(m.timestamp as string).toISOString(),
      curtidas: numero(m.like_count),
      comentarios: numero(m.comments_count),
    }));
}

const COMUNS = ["views", "reach", "saved", "shares"];

/** As medidas de um post. A Meta recusa o pedido inteiro se uma métrica não vale para o tipo: por isso listas separadas. */
export async function numerosDoPost(f: Fetch, post: PostDaConta, token: string): Promise<NumerosDoPost> {
  const metricas = post.tipo === "reels" ? [...COMUNS, "ig_reels_avg_watch_time"] : COMUNS;
  const r = await ler(f, `${post.id}/insights`, token, { metric: metricas.join(",") });
  const m = new Map<string, number | null>();
  for (const x of (r.data ?? []) as { name?: string; values?: { value?: unknown }[]; total_value?: { value?: unknown } }[]) {
    if (x.name) m.set(x.name, numero(x.values?.[0]?.value ?? x.total_value?.value));
  }
  // O tempo médio assistido vem em milissegundos.
  const ms = m.get("ig_reels_avg_watch_time") ?? null;
  return {
    views: m.get("views") ?? null,
    alcance: m.get("reach") ?? null,
    curtidas: post.curtidas,
    comentarios: post.comentarios,
    salvos: m.get("saved") ?? null,
    compartilhamentos: m.get("shares") ?? null,
    segundos_assistidos: ms === null ? null : Math.round(ms / 100) / 10,
  };
}

/** O que dá para saber sem a permissão de números. */
export const soOBasico = (p: PostDaConta): NumerosDoPost => ({
  views: null,
  alcance: null,
  curtidas: p.curtidas,
  comentarios: p.comentarios,
  salvos: null,
  compartilhamentos: null,
  segundos_assistidos: null,
});
