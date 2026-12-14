/**
 * PAGAMENTO LANÇADO PELA EQUIPE CHEGA À AGENTE. Medido em 14/12/2026: a Elaine pagou R$ 100 de entrada por uma amiga,
 * sem conseguir mandar o comprovante. O dono confirmou no banco e o pagamento foi registrado (o mesmo caminho do botão
 * "Pagamento recebido"), com turno pedido para a agente. A agente respondeu "te chamo assim que a confirmação chegar" e
 * nunca entregou a primeira noite: a única porta pela qual ela sabia de pagamento novo era o comprovante conferido na
 * própria conversa, e a trava do "caiu sem pagamento novo" ainda recusava a confirmação, porque a fala "os R$ 30 ficam
 * pra segunda" (posterior ao Pix) contava como cobrança mais nova que o pagamento.
 *
 * A régua: o último pagamento foi REGISTRADO há menos de 24 h e nenhuma fala da agente depois do registro anunciou
 * que caiu. Enquanto isso valer, o turno diz à agente que o pagamento entrou. Pura.
 */
import { anunciaPagamentoRecebido } from "./pagamento-anunciado";

export interface PagamentoRegistrado {
  valorCents: number;
  produto: string | null;
  registradoEm: Date;
}

const JANELA_MS = 24 * 3_600_000;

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
  return [
    "",
    "",
    `PAGAMENTO CONFIRMADO (registrado pela equipe, conferido no banco): ${valor}${p.produto ? ` — ${p.produto}` : ""}.`,
    "- Diga a ela, com suas palavras, que o pagamento caiu, e siga AGORA o que foi combinado: comece a entrega (se foi a entrada, a primeira etapa já sai neste turno).",
    "- Não peça comprovante nem cobre este valor de novo. Restante combinado para outra data continua combinado para aquela data.",
  ].join("\n");
}
