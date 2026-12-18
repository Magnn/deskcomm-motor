/**
 * O CRIATIVO SOBE NA META AO LADO DE UM ANÚNCIO QUE JÁ VENDEU: mesma mídia (imagem ou vídeo), mesma página, mesmo
 * botão de conversa e mesmo conjunto — só o texto muda. É o teste mais limpo de copy que existe: a única variável é o
 * texto, e o conjunto já está aprendido. O anúncio nasce PAUSADO; quem liga é a pessoa, no Gerenciador.
 *
 * Medido em 14/12/2026 nos anúncios vencedores de uma instalação: todos são `object_story_spec` com `link_data`
 * (imagem) ou `video_data` (vídeo), botão WHATSAPP_MESSAGE. Criativo dinâmico (`asset_feed_spec`) não é copiado —
 * a resposta diz isso em vez de criar um anúncio pela metade.
 */
import { graphVersion } from "@/lib/graph-version";

const GRAPH = "https://graph.facebook.com";

export interface TextoDoCriativo {
  texto: string;
  titulo: string;
  descricao: string;
}

type Spec = Record<string, unknown> & { link_data?: Record<string, unknown>; video_data?: Record<string, unknown> };

/** O `object_story_spec` do anúncio base com o texto novo. `null` quando o formato não é copiável. Pura. */
export function comTextoNovo(spec: Spec | null | undefined, t: TextoDoCriativo): Spec | null {
  if (!spec) return null;
  if (spec.link_data) {
    const { image_url: _url, picture: _pic, ...resto } = spec.link_data;
    return { ...spec, link_data: { ...resto, message: t.texto, name: t.titulo, description: t.descricao } };
  }
  if (spec.video_data) {
    // O vídeo leva a capa pelo hash; o endereço da capa vindo da leitura é temporário e a Meta recusa os dois juntos.
    const { image_url: _url, ...resto } = spec.video_data;
    return { ...spec, video_data: { ...resto, message: t.texto, title: t.titulo, link_description: t.descricao } };
  }
  return null;
}

export class ErroNaMeta extends Error {}

async function graph<T>(caminho: string, token: string, corpo?: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${GRAPH}/${graphVersion()}/${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const j = (await r.json().catch(() => ({}))) as { error?: { error_user_msg?: string; message?: string } } & T;
  if (!r.ok || j.error) throw new ErroNaMeta(j.error?.error_user_msg ?? j.error?.message ?? `Meta respondeu ${r.status}`);
  return j;
}

/**
 * Cria o criativo e o anúncio PAUSADO no conjunto do anúncio base — ou em `conjunto` (18/12/2026: a variação de um
 * campeão da ESCALA vai para o conjunto de TESTE, onde tem verba protegida e não disputa com os campeões).
 */
export async function subirPausado(token: string, e: { anuncioBase: string; nome: string; texto: TextoDoCriativo; conjunto?: string }): Promise<string> {
  const base = await graph<{ account_id: string; adset_id: string; creative?: { object_story_spec?: Spec; asset_feed_spec?: unknown } }>(
    `${e.anuncioBase}?fields=account_id,adset_id,creative{object_story_spec,asset_feed_spec}`,
    token,
  );
  const spec = comTextoNovo(base.creative?.object_story_spec, e.texto);
  if (spec === null) throw new ErroNaMeta("Esse anúncio usa um formato que ainda não dá para copiar (criativo dinâmico). Escolha outro anúncio base.");
  const conta = `act_${base.account_id}`;
  const criativo = await graph<{ id: string }>(`${conta}/adcreatives`, token, { name: e.nome, object_story_spec: spec });
  const anuncio = await graph<{ id: string }>(`${conta}/ads`, token, {
    name: e.nome,
    adset_id: e.conjunto ?? base.adset_id,
    creative: { creative_id: criativo.id },
    status: "PAUSED",
  });
  return anuncio.id;
}

export interface ConjuntoDaConta {
  id: string;
  nome: string;
  campanha: string;
  status: string;
}

/** Os conjuntos ligados ou pausados da conta, com os de TESTE primeiro (para a tela escolher onde subir). */
export async function conjuntosDaConta(token: string, contaId: string): Promise<ConjuntoDaConta[]> {
  const conta = contaId.startsWith("act_") ? contaId : `act_${contaId}`;
  const r = await graph<{ data?: Array<{ id: string; name: string; effective_status: string; campaign?: { name?: string } }> }>(
    `${conta}/adsets?fields=id,name,effective_status,campaign{name}&effective_status=${encodeURIComponent('["ACTIVE","PAUSED","CAMPAIGN_PAUSED"]')}&limit=100`,
    token,
  );
  const lista = (r.data ?? []).map((a) => ({ id: a.id, nome: a.name, campanha: a.campaign?.name ?? "", status: a.effective_status }));
  const teste = (c: ConjuntoDaConta) => (/\bteste\b/i.test(`${c.campanha} ${c.nome}`) ? 0 : 1);
  return lista.sort((a, b) => teste(a) - teste(b));
}

/** O texto que um anúncio tem no ar (título e texto principal). Puro sobre o `object_story_spec`. */
export function textoDoSpec(spec: Spec | null | undefined): { titulo: string | null; texto: string | null } {
  const d = spec?.link_data ?? spec?.video_data;
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return { titulo: s(d?.name ?? d?.title), texto: s(d?.message) };
}

/** Lê o texto de um anúncio na Meta, para a variação saber o que não repetir. */
export async function lerTextoDoAnuncio(token: string, adId: string): Promise<{ titulo: string | null; texto: string | null }> {
  const a = await graph<{ creative?: { object_story_spec?: Spec } }>(`${adId}?fields=creative{object_story_spec}`, token);
  return textoDoSpec(a.creative?.object_story_spec);
}
