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

/**
 * O recado do topo do chat ("a nossa conversa de antes está toda aqui"): só quando o histórico traz conversa que
 * NÃO passou pelo app. É o que segura quem chega do canal que vai sair do ar (22/12/2026): ver a história inteira,
 * nada perdido. Pura.
 */
export function temConversaDeAntes(mensagens: readonly Pick<MensagemDoChat, "peloApp">[]): boolean {
  return mensagens.some((m) => !m.peloApp);
}

/**
 * O pedido de e-mail dentro do chat (22/12/2026): o índice da PRIMEIRA resposta da guia pelo app — o cartão entra
 * logo abaixo dela e fica na história, sem empurrar as respostas novas. -1 = ainda não há (antes da primeira resposta o
 * pedido competiria com a conversa que nem começou). O número de WhatsApp vai sair do ar, e sem e-mail (ou Google)
 * quem troca de celular não tem por onde voltar.
 */
/**
 * Onde entra o pedido do aviso de resposta no chat (23/12/2026). Embaixo da última mensagem dela, que é quando ela
 * espera a resposta — ou embaixo da última resposta que chegou PELO APP, se veio depois. Quem chega do WhatsApp
 * tem a última fala no canal e as respostas guardadas no app embaixo dela: com o pedido só sob a fala dela, ele
 * ficava acima das respostas, fora da tela (o chat abre no fim). Medido: 5 avisos ligados no total. -1 = sem pedido.
 */
export function ondePedirAvisoNoChat(mensagens: readonly Pick<MensagemDoChat, "de" | "peloApp">[]): number {
  let ultimaDela = -1;
  let ultimaRespostaNoApp = -1;
  mensagens.forEach((m, i) => {
    if (m.de === "voce") ultimaDela = i;
    else if (m.de === "empresa" && m.peloApp) ultimaRespostaNoApp = i;
  });
  return Math.max(ultimaDela, ultimaRespostaNoApp);
}

export function ondePedirEmailNoChat(mensagens: readonly Pick<MensagemDoChat, "de" | "peloApp">[]): number {
  return mensagens.findIndex((m) => m.de === "empresa" && m.peloApp);
}
