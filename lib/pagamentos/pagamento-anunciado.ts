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

/**
 * A última COBRANÇA de verdade: código Pix, "Pra pagar no Pix", marca de Pix ou link de pagamento. A trava da mesa usa
 * esta, e não `ultimaCobrancaOuOferta`: depois do pagamento a agente repete o valor ("o seu Pix de R$ 27 caiu", "a mesa
 * custava R$ 27") e o relógio voltaria a zero — medido em 14 e 17/12 (Fran, Stheffanny), a entrega de quem tinha
 * acabado de pagar seria recusada. Sem pagamento nenhum, `pagamentoNaoConfere` já é verdade sem cobrança alguma.
 */
const COBRANCA_REAL = /(?:^|\n)\s*000201|pra pagar no pix|https?:\/\/\S*(?:pay|buy|checkout|pagar|pagamento)\S*|\[\[\s*(?:PIX|CHAVE PIX|COBRAR)\b/i;

export function ultimaCobrancaReal(falas: readonly { direction: string; body?: string | null; sent_at?: string | null }[]): Date | null {
  for (let i = falas.length - 1; i >= 0; i -= 1) {
    const f = falas[i]!;
    if (f.direction === "outbound" && f.sent_at && COBRANCA_REAL.test(f.body ?? "")) return new Date(f.sent_at);
  }
  return null;
}

/** `true` quando dizer que o pagamento caiu é mentira: nenhum pagamento depois da última cobrança, nem comprovante agora. */
export function pagamentoNaoConfere(e: { ultimoPagamento: Date | null; ultimaCobranca: Date | null; comprovanteConfirmado: boolean }): boolean {
  if (e.comprovanteConfirmado) return false;
  if (e.ultimoPagamento === null) return true;
  return e.ultimaCobranca !== null && e.ultimoPagamento.getTime() < e.ultimaCobranca.getTime();
}

/**
 * ABRIR A MESA SEM O PAGAMENTO CAIR. Medido em 21/12/2026 (Elaine): cobrou R$ 30 + R$ 7 da mesa do Joel, ela escreveu
 * "já foi enviado, confere", e a agente respondeu "Já abri a mesa do Joel com essa pergunta, e as cartas mostram…" —
 * leu a mesa inteira e, minutos depois, disse que o Pix ainda não tinha aparecido. Na mesma semana, "São R$ 27. Quer
 * que eu abra?" → "Abri a mesa da sua pergunta" (14/12) e "Então eu abro a mesa agora só pra essa pergunta" (15/12),
 * as duas sem pagamento. A trava do "caiu" não pega: a agente não DIZ que caiu, ela simplesmente entrega.
 *
 * Só o ato de abrir a mesa AGORA ("abri a mesa", "já abri", "abro a mesa agora", "estou abrindo a mesa"); a frase com
 * condição ("assim que cair eu abro a mesa", "se quiser, eu abro a mesa agora") é promessa, não entrega. A leitura
 * grátis abre a mesa com os 3 números ("me manda os números que eu abro a sua mesa agora"): a frase com números fica de
 * fora, e o turno ainda pula a trava com uma rodada de leitura em andamento. Medido na semana de 14–21/12: 816 falas
 * com "abrir a mesa", 12 depois de cobrança sem pagamento; destas, as 3 da escolha dos números eram leitura grátis. Pura.
 */
const ABRE_A_MESA =
  /(?:\bj[áa]\s+abri|(?:^|[^\p{L}])abri|\babro|\b(?:estou|t[ôo]|t[áa])\s+abrindo|\bvou\s+abrir)\s+(?:a\s+|essa\s+|esta\s+|sua\s+|tua\s+|a\s+sua\s+)+mesa\b/iu;
const ABRE_SO_AGORA = /\babro\s+(?:a\s+|essa\s+|esta\s+|sua\s+|a\s+sua\s+)+mesa\s+(?:agora|j[áa])|\bvou\s+abrir\s+(?:a\s+|essa\s+|esta\s+|sua\s+|a\s+sua\s+)+mesa\s+agora/iu;
const CONDICAO = /\b(?:assim que|quando|se\s+(?:voc[êe]|quiser|for|der|preferir|um dia)|se\b[^.!?\n]{0,20}\bquiser|depois que|logo que|pra quando|antes de|s[óo] depois)\b/iu;

const NUMEROS_DO_BARALHO = /\bn[úu]meros?\b|\b1\s*(?:a|à|até)\s*22\b/iu;

export function abreAMesaAgora(corpo: string): boolean {
  return corpo.split(/(?<=[.!?\n])/).some((frase) => {
    // A escolha dos números é a leitura grátis (ou a rodada já paga): "me manda os 3 números que eu abro a sua mesa agora".
    const achado = ABRE_A_MESA.exec(frase);
    if (achado === null || NUMEROS_DO_BARALHO.test(frase)) return false;
    // A condição vale perto do verbo ("assim que cair, eu abro a mesa", "abro a mesa quando o Pix cair"); um "quando" solto
    // na leitura que já saiu ("…e quando você chega perto ele volta") não desfaz a entrega.
    const perto = frase.slice(Math.max(0, achado.index - 60), achado.index + achado[0].length + 45);
    if (CONDICAO.test(perto)) return false;
    // "abro"/"vou abrir" só contam com "agora"/"já": "eu abro a mesa pra você" sem tempo é oferta.
    const presenteOuFuturo = /\b(?:abro|vou\s+abrir)\b/iu.test(frase) && !/\babri\b/iu.test(frase) && !/abrindo/iu.test(frase);
    return presenteOuFuturo ? ABRE_SO_AGORA.test(frase) : true;
  });
}

export const RECUSA_DA_MESA_SEM_PAGAMENTO =
  "Envio recusado: você abriu a mesa (ou disse que está abrindo) sem o pagamento ter caído — não há pagamento dela " +
  "depois da última cobrança ou oferta. NÃO abra a mesa, NÃO leia cartas e NÃO entregue o que foi cobrado. Diga que a " +
  "mesa abre assim que o Pix cair e peça o comprovante; se ela disse que já pagou, peça o comprovante para conferir.";

export const RECUSA_DO_PAGAMENTO_ANUNCIADO =
  "Envio recusado: o pagamento NÃO caiu — não há pagamento dela depois da última cobrança ou oferta. NÃO diga que caiu, " +
  "que recebeu nem que confirmou, e NÃO entregue o que ainda não foi pago. Se ela disse que vai pagar, mande a cobrança " +
  "(a chave Pix) e peça o comprovante; se ela disse que já pagou, peça o comprovante para conferir.";
