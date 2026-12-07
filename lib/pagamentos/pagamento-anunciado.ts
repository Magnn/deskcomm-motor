/**
 * PAGAMENTO ANUNCIADO SEM PAGAMENTO — a agente só diz "caiu aqui o seu Pix" quando caiu.
 *
 * Medido em 07/12/2026 (Darcy): ela pagou R$ 27 pela leitura da foto às 17:59; às 18:11 ouviu a oferta de outra
 * pergunta (R$ 27), respondeu "vou mandar agora, vai ser no Pix" e às 18:15 recebeu "Já caiu aqui o seu Pix" — e a
 * mesa foi aberta sem pagamento nenhum. O modelo leu o pagamento antigo como o novo.
 *
 * A regra é de tempo, e por isso não erra pelo valor: o pagamento que confirma tem de ser MAIS NOVO que a última
 * cobrança ou oferta com preço que a agente mandou. Um comprovante conferido neste turno também confirma. Pura.
 */

/** "caiu aqui o seu Pix", "recebi o seu pagamento", "seu Pix já entrou", "chegou a confirmação do cartão". */
const AFIRMA = [
  /\b(?:j[áa]\s+)?(?:caiu|chegou|entrou|recebi|confirmei|confirmad[oa]|compensou)\b[^.!?\n]{0,40}\b(?:pix|pagamento|valor|dinheiro|transfer[êe]ncia|dep[óo]sito|confirma[çc][ãa]o do cart[ãa]o)\b/i,
  /\b(?:pix|pagamento|valor|dinheiro)\b[^.!?\n]{0,25}\b(?:j[áa]\s+)?(?:caiu|chegou|entrou|foi confirmad[oa]|compensou)\b/i,
];
/** "assim que cair", "quando chegar", "ainda não caiu", "caiu aí?": espera ou pergunta, não afirmação. */
const NAO_AFIRMA = /\b(?:assim que|quando|se|ainda n[ãa]o|n[ãa]o|nada)\b[^.!?\n]{0,15}\b(?:caiu|cair|chegou|chegar|entrou|entrar|recebi|receber|compensou|confirm)|\b(?:caiu|chegou|entrou)\b[^.!?\n]{0,15}\?/i;

export function anunciaPagamentoRecebido(corpo: string): boolean {
  return corpo
    .split(/(?<=[.!?\n])/)
    .some((frase) => !NAO_AFIRMA.test(frase) && AFIRMA.some((r) => r.test(frase)));
}

/** A fala com preço ou cobrança que a agente mandou: é depois dela que o pagamento novo tem de cair. */
const COBRA_OU_OFERECE = /R\$\s*\d|(?:^|\n)\s*000201|https?:\/\/\S*(?:pay|buy|checkout|pagar|pagamento)\S*|\[\[\s*(?:PIX|CHAVE PIX)\b/i;

export function ultimaCobrancaOuOferta(falas: readonly { direction: string; body?: string | null; sent_at?: string | null }[]): Date | null {
  for (let i = falas.length - 1; i >= 0; i -= 1) {
    const f = falas[i]!;
    if (f.direction === "outbound" && f.sent_at && COBRA_OU_OFERECE.test(f.body ?? "")) return new Date(f.sent_at);
  }
  return null;
}

/** `true` quando dizer que o pagamento caiu é mentira: nenhum pagamento depois da última cobrança, nem comprovante agora. */
export function pagamentoNaoConfere(e: { ultimoPagamento: Date | null; ultimaCobranca: Date | null; comprovanteConfirmado: boolean }): boolean {
  if (e.comprovanteConfirmado) return false;
  if (e.ultimoPagamento === null) return true;
  return e.ultimaCobranca !== null && e.ultimoPagamento.getTime() < e.ultimaCobranca.getTime();
}

export const RECUSA_DO_PAGAMENTO_ANUNCIADO =
  "Envio recusado: o pagamento NÃO caiu — não há pagamento dela depois da última cobrança ou oferta. NÃO diga que caiu, " +
  "que recebeu nem que confirmou, e NÃO entregue o que ainda não foi pago. Se ela disse que vai pagar, mande a cobrança " +
  "(a chave Pix) e peça o comprovante; se ela disse que já pagou, peça o comprovante para conferir.";
