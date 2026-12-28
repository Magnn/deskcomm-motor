/**
 * O CALENDÁRIO DE POSTS — as regras puras (pedido do dono em 07/12/2026, etapa 5 da comparação com a HighLevel).
 *
 * Um post, Reels ou Story, agendado para uma ou mais contas conectadas: páginas do Facebook e contas do Instagram
 * ligadas a elas (as mesmas conexões do Messenger, `lib/channels/messenger/paginas.ts`). Quem publica é o cron
 * `api/v1/cron/publicacoes`, direto pela página conectada (`lib/channels/messenger/publicar.ts`), sem intermediário.
 *
 * O que cada rede aceita, conferido aqui antes de gravar (a recusa da Meta só viria na hora de publicar):
 * - Instagram não publica só texto: post e Story precisam de foto ou vídeo; foto só em JPG.
 * - Reels é sempre vídeo, nas duas redes.
 * - Story do Facebook precisa de foto ou vídeo.
 * - Pinterest (0995): só pin de foto (JPG ou PNG), com título; a pasta é conferida em `entrada.ts`.
 * - Kwai (0995): sem API de postagem — precisa de vídeo, e na hora marcada vira lembrete (`a_postar`).
 * - TikTok (0996): precisa de vídeo; vai para a caixa de entrada do TikTok e a pessoa publica pelo app (`a_postar`).
 *
 * Pura.
 */
export const FORMATOS = ["post", "reels", "story"] as const;
export type Formato = (typeof FORMATOS)[number];
export type Rede = "facebook" | "instagram" | "pinterest" | "kwai" | "tiktok";

/** Os limites do pin (os mesmos de `lib/channels/pinterest/api.ts`, repetidos aqui porque esta camada é pura). */
export const LIMITES_DO_PINTEREST = { titulo: 100, descricao: 800, alt: 500 } as const;
export type TipoDeMidia = "imagem" | "video";

export const STATUS = ["agendado", "publicando", "processando", "publicado", "parcial", "falhou", "cancelado", "a_postar"] as const;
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
  /** Só quando há Pinterest entre as contas. */
  pinterest?: { titulo: string; link: string; alt: string } | null;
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
  if (r.redes.includes("pinterest")) {
    if (r.formato !== "post") return "No Pinterest só sai post (pin de foto).";
    if (r.midia?.tipo !== "imagem") return "O pin precisa de uma foto (JPG ou PNG).";
    const titulo = r.pinterest?.titulo.trim() ?? "";
    if (!titulo) return "Escreva o título do pin.";
    if (titulo.length > LIMITES_DO_PINTEREST.titulo) return "O título do pin vai até 100 caracteres.";
    if (r.texto.length > LIMITES_DO_PINTEREST.descricao) return "A descrição do pin vai até 800 caracteres.";
    if ((r.pinterest?.alt.length ?? 0) > LIMITES_DO_PINTEREST.alt) return "O texto alternativo vai até 500 caracteres.";
    const link = r.pinterest?.link.trim() ?? "";
    if (link && !/^https:\/\/\S+$/.test(link)) return "O link do pin precisa começar com https://.";
  }
  if (r.redes.includes("kwai") && r.midia?.tipo !== "video") return "O Kwai precisa de um vídeo.";
  if (r.redes.includes("tiktok")) {
    if (r.midia?.tipo !== "video") return "O TikTok precisa de um vídeo.";
    if (r.formato === "story") return "No TikTok sai post ou Reels, não Story.";
  }
  return null;
}

export interface ResultadoDaConta {
  rede: Rede;
  id?: string;
  link?: string | null;
  /** Kwai: a hora chegou e falta a pessoa postar (`postei` grava `id: "manual"`). TikTok: o vídeo já está na caixa
   * de entrada do app e falta ela publicar (`caixa: true`). */
  manual?: "pendente";
  caixa?: boolean;
  /** O contêiner do Instagram ainda em processamento. */
  container?: string;
  container_desde?: string;
  erro?: string;
}

/** Já resolvida (publicada, com erro ou à espera da pessoa): o cron não mexe mais nela. */
export function contaResolvida(r: ResultadoDaConta | undefined): boolean {
  return !!r && (!!r.id || !!r.erro || r.manual === "pendente");
}

/** O status da publicação a partir do resultado de cada conta. */
export function statusFinal(contas: readonly string[], resultado: Record<string, ResultadoDaConta>): StatusDaPublicacao {
  const rs = contas.map((c) => resultado[c]);
  if (rs.some((r) => !contaResolvida(r))) return "processando";
  if (rs.some((r) => r?.manual === "pendente" && !r.id)) return "a_postar";
  const ok = rs.filter((r) => r?.id).length;
  if (ok === rs.length) return "publicado";
  return ok > 0 ? "parcial" : "falhou";
}
