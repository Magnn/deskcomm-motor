/**
 * O CALENDÁRIO DE POSTS — as regras puras (pedido do dono em 07/12/2026, etapa 5 da comparação com a HighLevel).
 *
 * Um post, Reels ou Story, agendado para uma ou mais contas conectadas: páginas do Facebook e contas do Instagram
 * ligadas a elas (as mesmas conexões do Messenger, `lib/channels/messenger/paginas.ts`). Quem publica é o cron
 * `api/v1/cron/publicacoes`, direto pela Graph API da Meta (`graph.ts`), sem intermediário — decisão do dono: a
 * Zernio sai do produto.
 *
 * O que cada rede aceita, conferido aqui antes de gravar (a recusa da Meta só viria na hora de publicar):
 * - Instagram não publica só texto: post e Story precisam de foto ou vídeo; foto só em JPG.
 * - Reels é sempre vídeo, nas duas redes.
 * - Story do Facebook precisa de foto ou vídeo.
 *
 * Pura.
 */
export const FORMATOS = ["post", "reels", "story"] as const;
export type Formato = (typeof FORMATOS)[number];
export type Rede = "facebook" | "instagram";
export type TipoDeMidia = "imagem" | "video";

export const STATUS = ["agendado", "publicando", "processando", "publicado", "parcial", "falhou", "cancelado"] as const;
export type StatusDaPublicacao = (typeof STATUS)[number];

/** Quanto tempo o Instagram tem para processar o vídeo antes de a publicação dar como falha. */
export const PRAZO_DO_PROCESSAMENTO_MS = 30 * 60 * 1000;
/** Uma publicação presa em "publicando" (o processo caiu no meio) volta à fila depois disto. */
export const PRESA_DEPOIS_DE_MS = 10 * 60 * 1000;

export interface Rascunho {
  formato: Formato;
  texto: string;
  midia: { tipo: TipoDeMidia; mime: string } | null;
  redes: readonly Rede[];
}

/** O que impede publicar; `null` = pode. */
export function problemaDaPublicacao(r: Rascunho): string | null {
  if (r.redes.length === 0) return "Escolha pelo menos uma conta.";
  if (r.formato === "reels" && r.midia?.tipo !== "video") return "Reels precisa de um vídeo.";
  if (r.formato === "story" && !r.midia) return "Story precisa de uma foto ou de um vídeo.";
  if (r.formato === "post" && !r.midia && !r.texto.trim()) return "Escreva um texto ou ponha uma foto ou um vídeo.";
  if (r.redes.includes("instagram")) {
    if (!r.midia) return "O Instagram não publica só texto: ponha uma foto ou um vídeo.";
    if (r.midia.tipo === "imagem" && !/^image\/jpe?g$/.test(r.midia.mime)) return "O Instagram só aceita foto em JPG.";
  }
  if (r.texto.length > 2200 && r.redes.includes("instagram")) return "A legenda do Instagram vai até 2.200 caracteres.";
  return null;
}

export interface ResultadoDaConta {
  rede: Rede;
  id?: string;
  link?: string | null;
  /** O contêiner do Instagram ainda em processamento. */
  container?: string;
  container_desde?: string;
  erro?: string;
}

/** Já resolvida (publicada ou com erro): não se mexe mais nela. */
export function contaResolvida(r: ResultadoDaConta | undefined): boolean {
  return !!r && (!!r.id || !!r.erro);
}

/** O status da publicação a partir do resultado de cada conta. */
export function statusFinal(contas: readonly string[], resultado: Record<string, ResultadoDaConta>): StatusDaPublicacao {
  const rs = contas.map((c) => resultado[c]);
  if (rs.some((r) => !contaResolvida(r))) return "processando";
  const ok = rs.filter((r) => r?.id).length;
  if (ok === rs.length) return "publicado";
  return ok > 0 ? "parcial" : "falhou";
}
