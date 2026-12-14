/**
 * ELA PEDIU A CHAVE: a cobrança sai NESTE turno, mesmo que a chave já tenha saído antes. Decisão do dono, 01/12/2026:
 * "a preferência é sempre pela chave Pix celular e enviar sempre que a pessoa pedir mesmo que já tenha enviado".
 *
 * Medido em 29/11/2026: uma cliente que tinha dito "hoje não tenho, meu salário sai dia 4" apagou a conversa e pediu a
 * chave três vezes ("Apaguei nossa conversa, favor mandar a chave do Pix", "Por favor, mandar a chave do pix", "Manda a
 * chave do pix, por favor"). As duas primeiras respostas foram "o nosso combinado do dia 4 segue de pé" e "a chave pode
 * ficar com você sem pressa": a pausa depois do "sem dinheiro" segurou o pagamento de quem pedia para pagar. Pura.
 */

import { PEDIDO_DO_COMPROVANTE } from "@/lib/pagamentos/como-pagar-pix";
import { trazCobranca } from "@/lib/pagamentos/cobranca-anunciada";

import { MARCA_DA_ENTRADA } from "./bloco-da-entrada";
import { MARCA_DO_RESTANTE } from "./restante";

type Fala = { direction: string; body?: string | null };

const semAcento = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const PEDE = [
  /\b(?:mandar?|mande|enviar?|envie|passar?|passe|reenviar?|qual|cade|me\s+(?:da|de))\b.{0,25}\b(?:chave|pix)\b/,
  /\b(?:chave|pix)\b.{0,20}\b(?:de novo|novamente|outra vez)\b/,
  /\bquero\s+(?:pagar|fazer\s+o\s+pix|fechar)\b/,
  // A mensagem pronta do anúncio de remarketing ("Quero a minha Leitura Completa"): é o sim. Medido em 14/12/2026: a
  // Santina escreveu isso, ouviu o preço e "quer que eu abra?", e a chave nunca saiu.
  /\bquero\s+(?:a\s+)?(?:minha\s+)?leitura\s+completa\b/,
];
/** "não posso passar pix", "não tenho pix": é o contrário de pedir. */
const NEGA = /\bnao\s+(?:posso|consigo|tenho|da|vou|quero)\b.{0,20}\b(?:pix|pagar|chave)\b/;

/** Esta fala pede a chave ou pede para pagar. */
export function falaPedeAChave(texto: string | null | undefined): boolean {
  if (!texto) return false;
  const t = semAcento(texto);
  return !NEGA.test(t) && PEDE.some((r) => r.test(t));
}

/** As falas dela desde a nossa última mensagem pedem a chave. */
export function pediuAChave(mensagens: readonly Fala[]): boolean {
  for (let i = mensagens.length - 1; i >= 0 && mensagens[i]!.direction !== "outbound"; i -= 1) {
    if (mensagens[i]!.direction === "inbound" && falaPedeAChave(mensagens[i]!.body)) return true;
  }
  return false;
}

export function blocoDoPedidoDaChave(pediu: boolean): string {
  if (!pediu) return "";
  return [
    "",
    "",
    "ELA PEDIU A CHAVE PIX NESTA RODADA (VALE ACIMA DA PAUSA DA VENDA E DE QUALQUER COMBINADO DE DATA)",
    "- Mande a cobrança AGORA, neste envio, do jeito de sempre (o link do produto ou a marca [[PIX: …]]), no valor que está na mesa: o sistema manda a chave Pix (celular) para copiar.",
    "- Mande mesmo que a chave já tenha saído antes: ela pode ter apagado a conversa ou não ter achado. Nunca diga que já mandou nem peça para ela procurar lá em cima.",
    "- É PROIBIDO responder só com o combinado, a data ou \"sem pressa\" no lugar da chave. No máximo meia frase de acolhimento, e a cobrança.",
  ].join("\n");
}

/**
 * A CHAVE NÃO DEPENDE DE O MODELO LEMBRAR. Medido em 07/12/2026: a Selma pediu a chave duas vezes ("Passa a chave pix")
 * e recebeu "Você já está com o app do banco aberto?" e "Deixa eu conferir aqui o seu restante e já te mando". Quando
 * ela pediu e a resposta do modelo não traz cobrança nenhuma, o sistema acrescenta a cobrança à resposta:
 * - restante combinado: a marca do restante (o sistema gera a chave com o valor e o nome do produto);
 * - entrada no valor que ela disse: a marca da entrada;
 * - fora disso: a chave da empresa, para copiar, com o nome do titular.
 * `null` quando ela não pediu, a resposta já cobra, a cobrança já saiu neste turno ou não há como cobrar. Pura.
 */
export function complementoDaChave(e: {
  pediu: boolean;
  corpo: string;
  cobrancaJaSaiuNoTurno: boolean;
  restante: boolean;
  entrada: boolean;
  chave: { chave: string; titular: string } | null;
  /** Ela pediu cartão: aí o link basta. Sem isso, link de cartão sozinho não é a chave que ela pediu (07/12/2026). */
  pediuCartao?: boolean;
}): string | null {
  if (!e.pediu || e.cobrancaJaSaiuNoTurno || trazPix(e.corpo)) return null;
  if (e.pediuCartao && trazCobranca(e.corpo)) return null;
  if (e.restante) return `[[PIX: ${MARCA_DO_RESTANTE}]]`;
  if (e.entrada) return `[[PIX: ${MARCA_DA_ENTRADA}]]`;
  if (e.chave === null) return null;
  return ["Minha chave Pix vai na próxima mensagem, é só copiar:", e.chave.chave, `No nome de *${e.chave.titular}*`, PEDIDO_DO_COMPROVANTE].join("\n\n");
}

/** A resposta já traz o Pix (marca, código copia e cola ou a chave num balão)? Link de cartão não conta. */
const PIX_NO_CORPO =
  /\[\[\s*(?:PIX|CHAVE PIX)\b[^\]]*\]\]|(?:^|\n)\s*000201|(?:^|\n)\s*(?:\d{10,11}|\d{14}|[^\s@]+@[^\s@]+\.[^\s@]+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\s*(?:\n|$)/i;

export function trazPix(corpo: string): boolean {
  return PIX_NO_CORPO.test(corpo);
}
