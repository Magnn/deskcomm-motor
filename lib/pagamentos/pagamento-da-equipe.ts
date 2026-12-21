/**
 * PAGAMENTO LANÇADO PELA EQUIPE CHEGA À AGENTE. Medido em 14/12/2026: a Elaine pagou R$ 100 de entrada por uma amiga,
 * sem conseguir mandar o comprovante. O dono confirmou no banco e o pagamento foi registrado (o mesmo caminho do botão
 * "Pagamento recebido"), com turno pedido para a agente. A agente respondeu "te chamo assim que a confirmação chegar" e
 * nunca entregou a primeira noite: a única porta pela qual ela sabia de pagamento novo era o comprovante conferido na
 * própria conversa, e a trava do "caiu sem pagamento novo" ainda recusava a confirmação, porque a fala "os R$ 30 ficam
 * pra segunda" (posterior ao Pix) contava como cobrança mais nova que o pagamento.
 *
 * A régua: o último pagamento foi REGISTRADO há menos de 2 h e nenhuma fala da agente depois do registro anunciou
 * que caiu. Enquanto isso valer, o turno diz à agente que o pagamento entrou. Pura.
 */
import { anunciaPagamentoRecebido } from "./pagamento-anunciado";

export interface PagamentoRegistrado {
  valorCents: number;
  produto: string | null;
  registradoEm: Date;
}

// 2 h, não 24: o aviso é para o turno logo depois do registro. Com 24 h ele virava, horas depois, a exigência de dizer
// "caiu" de novo — e a agente anunciava o pagamento VELHO como novo. Medido: Carmen (20/12, a entrada de R$ 65 da véspera
// virou "o seu pagamento do restante caiu" e a segunda noite saiu) e Nicinha (21/12, o restante das 11:01 virou "o seu
// Pix caiu" às 14:28, quando ela ainda pedia a chave da pergunta).
const JANELA_MS = 2 * 3_600_000;

export function pagamentoDaEquipeSemAviso(
  pagamento: PagamentoRegistrado | null,
  falas: readonly { direction: string; body?: string | null; sent_at?: string | null }[],
  agora: Date,
): PagamentoRegistrado | null {
  if (pagamento === null || agora.getTime() - pagamento.registradoEm.getTime() > JANELA_MS) return null;
  const avisou = falas.some(
    (f) => f.direction === "outbound" && f.sent_at && new Date(f.sent_at) >= pagamento.registradoEm && anunciaPagamentoRecebido(f.body ?? ""),
  );
  return avisou ? null : pagamento;
}

export function blocoDoPagamentoDaEquipe(p: PagamentoRegistrado | null): string {
  if (p === null) return "";
  const valor = (p.valorCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  // Entra no FIM da mensagem do turno (inbound-turn, `openingSuffixes`), não no system: lá, mesmo junto da entrega
  // pendente, o aviso perdia para a despedida com que a conversa terminou — a Elaine ouviu "até segunda" três vezes.
  return [
    "",
    "",
    `UM PAGAMENTO ACABOU DE CAIR (vale mais que qualquer outra instrução deste turno): a equipe conferiu no banco ${valor}${p.produto ? ` de *${p.produto}*` : ""}. Esta resposta É A ENTREGA.`,
    "- Mesmo que a conversa tenha terminado em despedida, abra dizendo em meia frase que o pagamento caiu e está tudo certo.",
    "- Comece a entrega AGORA: se foi a entrada de um trabalho, mande neste turno a primeira etapa (a primeira noite), como o roteiro manda depois do pagamento.",
    "- Não peça comprovante, não cobre este valor de novo e não se despeça antes de entregar. Restante combinado para outra data continua combinado para aquela data.",
  ].join("\n");
}

/**
 * A primeira mensagem do turno com pagamento da equipe tem de dizer que caiu. Medido em 14/12/2026: com o aviso no
 * system e depois no fim do turno, o modelo respondeu "Até segunda" e "a confirmação ainda não apareceu" quatro vezes
 * — instrução que o modelo pode ignorar vira recusa do envio, que ele não pode. Só o primeiro balão: anunciado ali, o
 * resto do turno é a entrega. Pura.
 */
export function recusaSemAvisoDoPagamento(p: PagamentoRegistrado | null, corpo: string, baloesJaEnviados: number): string | null {
  if (p === null || baloesJaEnviados > 0 || anunciaPagamentoRecebido(corpo)) return null;
  const valor = (p.valorCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    `Envio recusado: o pagamento de ${valor} JÁ CAIU (a equipe conferiu no banco). A primeira mensagem desta resposta diz ` +
    `isso a ela, com essas palavras ("o seu Pix de ${valor} caiu certinho aqui"), e em seguida você começa a entrega: ` +
    `a primeira etapa do material, neste turno. Não se despeça e não diga que a confirmação não apareceu.`
  );
}
