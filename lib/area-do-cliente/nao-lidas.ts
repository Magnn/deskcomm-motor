/**
 * As respostas do chat que ela ainda não viu, sem dependência do servidor: a página decide por elas se a área abre
 * na Conversa, e o navegador põe o número no ícone da aba (`_chat.tsx` → `_abas.tsx`).
 */
import type { MensagemDoChat } from "./chat";

/** O chat avisa as abas quantas respostas novas há (`detail` = o número). */
export const EVENTO_NAO_LIDAS = "area:chat-nao-lidas";

/**
 * Quantas respostas entregues no app ela ainda não viu. Só as do app: resposta que saiu pelo WhatsApp ela leu lá, e
 * contar essas faria toda cliente do zap cair no chat ao abrir a área. Puro.
 */
export function naoLidasNoApp(mensagens: readonly Pick<MensagemDoChat, "de" | "noApp" | "status">[]): number {
  return mensagens.filter((m) => m.de === "empresa" && m.noApp && m.status !== "lida").length;
}
