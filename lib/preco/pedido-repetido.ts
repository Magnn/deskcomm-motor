/**
 * O MESMO PEDIDO NÃO SAI EM SEGUIDA.
 *
 * Medido em 28/11/2026: uma cliente disse "pago quando cair o pagamento" e ouviu "me manda o comprovante" quatro vezes
 * em três minutos; outra recebeu "me diz 3 números de 1 a 22" duas vezes no mesmo turno. Pedido repetido a quem já ouviu
 * é cobrança, e quem combinou pagar depois some.
 *
 * - Comprovante: um pedido a cada 30 minutos, até chegar imagem ou documento. O balão da cobrança (chave ou link) passa
 *   sempre: é ele que ensina a pagar.
 * - Os 3 números: um pedido por turno.
 *
 * Puro. Quem lê o histórico é o turno.
 */
const PEDE_COMPROVANTE = /\b(?:me\s+)?(?:mand|envi)\w*\b[^.?!\n]{0,40}\bcomprovante\b|\bcomprovante\b[^.?!\n]{0,30}\b(?:aqui|pra mim)\b[^.?!\n]{0,20}\bconfir/i;
const PEDE_NUMEROS = /\b3\s+n[úu]meros?\b|\btr[êe]s\s+n[úu]meros?\b/i;
const E_COBRANCA = /(^|\s)000201|pra pagar no pix|https?:\/\/\S+|\b\d{10,13}\b/i;
const JANELA_DO_COMPROVANTE_MS = 30 * 60 * 1000;

interface Fala {
  direction: string;
  body?: string | null;
  sent_at?: string;
  type?: string;
}

export const RECUSA_DO_COMPROVANTE_REPETIDO =
  "Você já pediu o comprovante há pouco: esta mensagem pede de novo e NÃO foi enviada. Responda só ao que ela disse, sem falar de comprovante nem de pagamento. Quando ela pagar, ela manda.";
export const RECUSA_DOS_NUMEROS_REPETIDOS =
  "Você já pediu os 3 números nesta resposta: esta mensagem pede de novo e NÃO foi enviada. Siga sem repetir o pedido.";

/** A recusa quando `corpo` repete um pedido recente; null quando pode sair. */
export function pedidoRepetido(corpo: string, historico: readonly Fala[], baloesDoTurno: readonly string[], agora: Date): string | null {
  if (PEDE_NUMEROS.test(corpo) && baloesDoTurno.some((b) => PEDE_NUMEROS.test(b))) return RECUSA_DOS_NUMEROS_REPETIDOS;
  if (!PEDE_COMPROVANTE.test(corpo) || E_COBRANCA.test(corpo)) return null;
  if (baloesDoTurno.some((b) => PEDE_COMPROVANTE.test(b))) return RECUSA_DO_COMPROVANTE_REPETIDO;
  for (let i = historico.length - 1; i >= 0; i -= 1) {
    const m = historico[i]!;
    if (m.sent_at && agora.getTime() - new Date(m.sent_at).getTime() > JANELA_DO_COMPROVANTE_MS) break;
    if (m.direction === "inbound" && (m.type === "image" || m.type === "document")) return null;
    if (m.direction === "outbound" && PEDE_COMPROVANTE.test(m.body ?? "")) return RECUSA_DO_COMPROVANTE_REPETIDO;
  }
  return null;
}
