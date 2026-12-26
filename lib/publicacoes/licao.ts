/**
 * A LIÇÃO DA SEMANA — o que os posts da própria conta mostram, por conta e não por palpite de modelo.
 *
 * Compara cada post com os outros da MESMA conta: pelos números aos 7 dias (o acumulado favorece o post antigo), e só
 * entre posts com 7 dias ou mais. Grupo com menos de 3 posts não vira indício, e com menos de 6 posts medidos a resposta
 * é "ainda não dá para concluir". Tudo aqui é indício: o post que foi bem pode ter ido por outro motivo.
 *
 * Pura.
 */
import type { NumerosDoPost } from "@/lib/channels/messenger/numeros";

export interface PostMedido {
  id: string;
  conta_ref: string;
  tipo: "reels" | "feed";
  legenda: string;
  link: string | null;
  publicado_em: string;
  numeros: NumerosDoPost;
  numeros_7d: NumerosDoPost | null;
}

export const MINIMO_DE_POSTS = 6;
export const MINIMO_POR_GRUPO = 3;
/** Quanto um grupo precisa superar o outro para valer a pena dizer. */
export const DIFERENCA_QUE_CONTA = 1.5;
const DIA_MS = 86_400_000;
export const DIAS_PARA_COMPARAR = 7;
const LEGENDA_CURTA = 150;

export type Grupo = "reels" | "feed" | "manha" | "tarde" | "noite" | "madrugada" | "legenda_curta" | "legenda_longa" | "com_pergunta" | "sem_pergunta";

export interface Indicio {
  melhor: Grupo;
  pior: Grupo;
  /** Quantas vezes a mediana de views do melhor grupo é a do pior. */
  vezes: number;
  posts: number;
}

export interface Destaque {
  motivo: "mais_visto" | "mais_guardado" | "mais_comentado" | "mais_assistido";
  post: string;
  valor: number;
}

export type Licao =
  | { situacao: "sem_permissao" }
  /** Há posts, e a Meta ainda não mandou visualização de nenhum (atraso de até 48 h ou falha na leitura). */
  | { situacao: "sem_numeros" }
  | { situacao: "poucos_posts"; medidos: number; faltam: number }
  | { situacao: "pronta"; medidos: number; medianaDeViews: number; destaques: Destaque[]; indicios: Indicio[] };

const mediana = (xs: number[]): number => {
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};

function periodo(iso: string, fuso: string): Grupo {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: fuso, hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)));
  return h < 6 ? "madrugada" : h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
}

/** Os números que valem para comparar: a foto dos 7 dias ou, em post já velho quando foi medido, o acumulado. */
const paraComparar = (p: PostMedido): NumerosDoPost => p.numeros_7d ?? p.numeros;

export function licaoDosPosts(posts: readonly PostMedido[], agora: Date, fuso: string): Licao {
  if (posts.length > 0 && posts.every((p) => p.numeros.views === null)) {
    return { situacao: posts.some((p) => p.numeros.sem_permissao) ? "sem_permissao" : "sem_numeros" };
  }
  const medidos = posts
    .filter((p) => agora.getTime() - Date.parse(p.publicado_em) >= DIAS_PARA_COMPARAR * DIA_MS)
    .map((p) => ({ p, n: paraComparar(p) }))
    .filter((x): x is { p: PostMedido; n: NumerosDoPost & { views: number } } => x.n.views !== null && x.n.views > 0);
  if (medidos.length < MINIMO_DE_POSTS) return { situacao: "poucos_posts", medidos: medidos.length, faltam: MINIMO_DE_POSTS - medidos.length };

  const destaque = (motivo: Destaque["motivo"], valor: (n: NumerosDoPost & { views: number }) => number | null): Destaque[] => {
    const melhor = medidos
      .map((x) => ({ post: x.p.id, valor: valor(x.n) }))
      .filter((x): x is { post: string; valor: number } => x.valor !== null && x.valor > 0)
      .sort((a, b) => b.valor - a.valor)[0];
    return melhor ? [{ motivo, ...melhor }] : [];
  };

  const dimensoes: ((p: PostMedido) => Grupo)[] = [
    (p) => p.tipo,
    (p) => periodo(p.publicado_em, fuso),
    (p) => (p.legenda.length <= LEGENDA_CURTA ? "legenda_curta" : "legenda_longa"),
    (p) => (p.legenda.includes("?") ? "com_pergunta" : "sem_pergunta"),
  ];
  const indicios: Indicio[] = [];
  for (const grupoDe of dimensoes) {
    const grupos = new Map<Grupo, number[]>();
    for (const { p, n } of medidos) grupos.set(grupoDe(p), [...(grupos.get(grupoDe(p)) ?? []), n.views]);
    const validos = [...grupos].filter(([, v]) => v.length >= MINIMO_POR_GRUPO).map(([g, v]) => ({ g, m: mediana(v), n: v.length })).sort((a, b) => b.m - a.m);
    const [melhor, pior] = [validos[0], validos.at(-1)];
    if (!melhor || !pior || melhor === pior || melhor.m / pior.m < DIFERENCA_QUE_CONTA) continue;
    indicios.push({ melhor: melhor.g, pior: pior.g, vezes: Math.round((melhor.m / pior.m) * 10) / 10, posts: melhor.n + pior.n });
  }

  return {
    situacao: "pronta",
    medidos: medidos.length,
    medianaDeViews: Math.round(mediana(medidos.map((x) => x.n.views))),
    destaques: [
      ...destaque("mais_visto", (n) => n.views),
      // Por 100 visualizações: sem dividir, o mais visto ganharia tudo.
      ...destaque("mais_guardado", (n) => (n.salvos === null && n.compartilhamentos === null ? null : Math.round((((n.salvos ?? 0) + (n.compartilhamentos ?? 0)) / n.views) * 1000) / 10)),
      ...destaque("mais_comentado", (n) => n.comentarios),
      ...destaque("mais_assistido", (n) => n.segundos_assistidos),
    ],
    indicios: indicios.sort((a, b) => b.vezes - a.vezes),
  };
}

const NOME: Record<Grupo, string> = {
  reels: "Reels",
  feed: "foto ou carrossel",
  manha: "post da manhã",
  tarde: "post da tarde",
  noite: "post da noite",
  madrugada: "post da madrugada",
  legenda_curta: "legenda curta",
  legenda_longa: "legenda longa",
  com_pergunta: "legenda com pergunta",
  sem_pergunta: "legenda sem pergunta",
};

/** Os indícios em frase, para o aviso da Central e para o gerador do Estúdio. */
export const frasesDaLicao = (l: Licao): string[] =>
  l.situacao === "pronta"
    ? l.indicios.map((i) => `${NOME[i.melhor]} teve ${String(i.vezes).replace(".", ",")}x mais visualizações que ${NOME[i.pior]} (${i.posts} posts)`)
    : [];
