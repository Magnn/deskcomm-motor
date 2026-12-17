/**
 * A RECUSA AUTOMÁTICA DO MODELO NÃO CHEGA À PESSOA.
 *
 * 16/12/2026: numa conversa delicada (a cliente falava em sofrimento intenso), saiu para ela, no meio das mensagens em
 * português, "I'm sorry, but I can't help with this request." — a frase pronta de segurança do modelo, em inglês. Para
 * quem está frágil, é uma porta batida por uma máquina. O envio recusa e o modelo recebe a instrução de responder em
 * português, no tom da conversa. Só o texto pronto em inglês é barrado: conversa em inglês com cliente de fora
 * (campanha do exterior) não começa com essas fórmulas de recusa.
 *
 * Puro.
 */
const RECUSA_EM_INGLES =
  /^\W*(?:i['’]?m\s+(?:really\s+)?sorry,?\s+(?:but\s+)?i\s+(?:can(?:no|['’])t|am\s+(?:not\s+able|unable))|i\s+(?:can(?:no|['’])t|am\s+unable\s+to|won['’]t)\s+(?:help|assist|provide|comply|do\s+that)|sorry,?\s+(?:but\s+)?i\s+can(?:no|['’])t|as\s+an\s+ai\b)/i;

export const INSTRUCAO_DA_RECUSA_DO_MODELO =
  'Envio recusado: esta mensagem é uma recusa automática em inglês e NÃO pode chegar à pessoa. Responda em português, ' +
  'no tom acolhedor da conversa. Se o assunto for sofrimento ou risco à vida, acolha, pergunte se ela está em segurança ' +
  'e indique o CVV (188, grátis, a qualquer hora). Se não puder ajudar com o pedido, diga isso com carinho, em português.';

/** A instrução de recusa quando o balão é a recusa pronta do modelo; `null` quando pode seguir. */
export function recusaDoModelo(corpo: string | null | undefined): string | null {
  return RECUSA_EM_INGLES.test(corpo ?? '') ? INSTRUCAO_DA_RECUSA_DO_MODELO : null;
}
