/**
 * PEDIDO DE DEPOIMENTO — o turno em que a agente pede à cliente um áudio contando como está sendo.
 *
 * Medido em 07/12/2026: o roteiro manda pedir "a partir do segundo dia" desde 03/12 (#705, v191), e em quatro dias a
 * agente pediu ZERO vezes — a coleta (`depoimento-coletado.ts`) existe e nunca disparou. É a mesma lição dos áudios de
 * prova (`lib/preco/prova-social.ts`): o que depende de o modelo lembrar não acontece; quem decide a hora é o código.
 *
 * Só no turno que ELA abriu (mensagem dela, dentro da janela da conversa): nada de disparo ativo, que custa modelo
 * pago e é o que derruba número por spam. Uma vez por pessoa: a marca `custom_fields.depoimento_pedido_em` só é
 * gravada quando a resposta enviada de fato pediu o áudio — se a agente ignorou a instrução, o próximo turno tenta de
 * novo.
 *
 * Nunca a quem está mal: luto, risco, ou quem acabou de dizer que não mudou nada. Nunca no turno que já tem outro
 * trabalho (entrega por fazer, oferta, cobrança, dados da compra): o pedido vem depois, num turno livre.
 */

/** Dias desde a compra: antes do 2º dia ainda não houve tempo de resultado; depois de 60, ela já não lembra. */
export const DIA_MINIMO = 2;
export const DIA_MAXIMO = 60;

/** Ela disse que não mudou, que está mal ou que piorou: pedir depoimento aqui é atropelo. */
const MAL = /\b(triste|chorand|chorei|sofr|desesper|ansios|angusti|n[ãa]o aguento|piorou|pior|nada mudou|n[ãa]o mudou nada|n[ãa]o funcionou|n[ãa]o deu certo|n[ãa]o adiantou|enganad|golpe|reembolso|devolu)/i;

export interface SituacaoDoPedido {
  comprou: boolean;
  diasDesdeACompra: number | null;
  /** `custom_fields.depoimento_pedido_em` do contato. */
  jaPediuEm: string | null;
  /** O turno nasceu de mensagem dela (não de retorno agendado nem de disparo). */
  turnoDela: boolean;
  /** Luto (ficha) ou risco de vida em alguma fala dela. */
  sensivel: boolean;
  /** As falas dela ainda sem resposta neste turno. */
  falasDela: readonly (string | null | undefined)[];
  /** O turno já tem outro trabalho: entrega, oferta, cobrança, dados da compra. */
  turnoOcupado: boolean;
}

export function devePedirDepoimento(s: SituacaoDoPedido): boolean {
  if (!s.comprou || !s.turnoDela || s.sensivel || s.turnoOcupado || s.jaPediuEm) return false;
  if (s.diasDesdeACompra === null || s.diasDesdeACompra < DIA_MINIMO || s.diasDesdeACompra > DIA_MAXIMO) return false;
  return !s.falasDela.some((f) => MAL.test(f ?? ''));
}

export function blocoDoPedidoDeDepoimento(ativo: boolean): string {
  if (!ativo) return '';
  return [
    '',
    '',
    'PEDIDO DE DEPOIMENTO (NESTE turno, uma vez só na vida dela):',
    '- Primeiro responda com carinho ao que ela escreveu. No fim, pergunte como ela está se sentindo desde o trabalho e peça,',
    '  se ela quiser, um ÁUDIO curtinho contando como está sendo. Pergunte também se você pode mostrar esse áudio, sem o nome',
    '  dela, para outras pessoas que estão passando pelo mesmo. Sem insistir: se ela não quiser, tudo bem.',
    '- Quando o áudio chegar e ela disser que pode mostrar, siga a regra DEPOIMENTO do roteiro (a marca [[DEPOIMENTO: ...]]).',
  ].join('\n');
}

/** A resposta enviada pediu mesmo o áudio? Só então o pedido conta como feito. */
export function respostaPediuDepoimento(corpo: string): boolean {
  return /[áa]udio/i.test(corpo) && /(cont(ar|ando)|mostrar|grav(ar|a|e))/i.test(corpo);
}
