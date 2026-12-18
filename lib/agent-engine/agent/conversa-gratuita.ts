/**
 * O LIMITE DA CONVERSA GRATUITA — quem ouviu a oferta e não comprou não ganha atendimento sem fim.
 *
 * ─── O que se via em produção ─────────────────────────────────────────────────────────
 * Medido de 08 a 12/10/2026: 25.918 de 56.616 mensagens do agente foram para quem já tinha recebido a leitura
 * gratuita e não pagou nada; 229 conversas passaram de 30 balões depois da leitura. O roteiro dizia que o
 * acompanhamento é de quem comprou, e o modelo seguia conversando: perguntava da vida da pessoa, aconselhava,
 * puxava assunto. Instrução em texto não segurou; a regra precisa ser do código.
 *
 * ─── A régua ──────────────────────────────────────────────────────────────────────────
 * Depois que o preço foi dito, cada RODADA da pessoa (o que ela escreve entre duas falas do agente) é
 * comercial ou não. Comercial é a que fala de pagar, de valor, de data, do que está à venda, ou traz um número.
 * As rodadas não comerciais que o agente já respondeu são a conversa gratuita. Quando elas chegam ao limite
 * que o operador definiu e a rodada atual também não é comercial, cada resposta fica curta e leva UMA oferta, a que
 * mais responde ao que ela contou. Sem relógio (27/11/2026): só depois de um não ou de "sem dinheiro" o valor recusado
 * não volta por um tempo (`emPausaDaOferta`), e a oferta vira o passo menor.
 *
 * ─── Silêncio até o pagamento (09/12/2026) ─────────────────────────────────────────────
 * Até 01/11/2026, depois de dois avisos o turno terminava sem responder; de 01/11 a 09/12 nunca houve silêncio (quem
 * não aceitou hoje pode aceitar amanhã). Decisão do dono em 09/12: quem passa do limite sem comprar "sai até pagar".
 * No limite vai UMA despedida; depois, a rodada não comercial fica sem resposta (`conversaGratuitaEncerrada`). Quem
 * já comprou nunca entra aqui (quem chama exclui quem tem a tag `pago`), e a rodada comercial reabre a conversa.
 *
 * ─── Primeiro a cobrança (11/12/2026) ──────────────────────────────────────────────────
 * Medido: de 14 conversas caladas, só 7 tinham recebido a chave ou o link; as outras só tinham ouvido um valor. Dono:
 * "a cigana deve cobrar primeiro e ver se a pessoa enrola ou se vai ter data pra pagar". Então a despedida e o silêncio
 * contam as rodadas DEPOIS DA COBRANÇA (`ancora: 'cobranca'`); quem passou do limite sem ter sido cobrada recebe a
 * cobrança (`blocoDaHoraDeCobrar`), e falar de um dia ("sexta", "amanhã", "quando receber") é comercial.
 *
 * ─── O que NUNCA é limitado ───────────────────────────────────────────────────────────
 * Quem já pagou, quem tem um período pago valendo (quem chama decide), a rodada comercial (é a venda
 * acontecendo) e a rodada com sinal de risco à vida ou de violência: a regra de cuidado vem antes de qualquer
 * regra de cobrança.
 *
 * Tudo aqui é puro.
 */
import { trazCobranca } from '@/lib/pagamentos/cobranca-anunciada';
import { emPausaDaOferta } from '@/lib/preco/pausa-da-oferta';

export interface MensagemDaConversa {
  direction: string;
  body: string | null | undefined;
  sent_at?: string;
}

/** O preço foi dito por quem atende. O mesmo sinal que `lib/preco` usa. */
const PRECO_DITO = /R\$\s?\d|\b\d+(?:[.,]\d+)?\s*reais?\b/i;

/**
 * A rodada fala de comprar, pagar, valor, data ou do que está à venda — ou traz um número (escolha, valor, dia).
 * Dúvida e desconfiança sobre a oferta ("funciona?", "é golpe?", "tem garantia?") também são comerciais: medido,
 * quem pergunta isso compra mais do que quem diz "ok".
 */
const COMERCIAL =
  /\d|d[úu]vida|n[ãa]o\s+entend|como\s+funciona|\besper(?:a|ar|e)\b|\bpag|\bpix\b|\bvalor|\bquanto\b|\bpre[çc]o|\breais\b|r\$|\blink\b|\bcart[ãa]o|\bparcel|\bquero\b|\baceito\b|pode\s+mandar|\breceb|\bsal[áa]rio|\bboleto|comprovante|\bdinheiro|\bdesconto|\bentrada\b|\brestante|\bcomprar|\bcontrat|\bfa[çc]o\b|\bcomo (eu )?fa[çc]o|\bfunciona|\bgolpe|\bgarant|\bconfi[aáo]|\bseguro\b|\benganad|\btrabalho|\brito\b|\bresultado|\bdemora|\bquanto tempo|\bpergunta|\bacompanhamento|\bamanh[ãa]|semana que vem|m[êe]s que vem|\b(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b|fim do m[êe]s|come[çc]o do m[êe]s|in[íi]cio do m[êe]s|\[(?:image|imagem|foto|document|documento|arquivo)|o cliente enviou uma m[íi]dia/i;

/** Sinal de risco à vida ou de violência: aqui o limite nunca vale. */
const RISCO =
  /suic|me matar|tirar (a )?minha vida|n[ãa]o quero mais viver|quero morrer|vontade de morrer|me machucar|me cortar|me bate\b|me bateu|me agrid|apanh(o|ei|ando)|viol[êe]ncia|me amea[çc]/i;


/** A chave em `messages.metadata` da mensagem deixada sem resposta de propósito (ver `conversaGratuitaEncerrada`). */
export const MARCA_DO_SILENCIO_ATE_O_PAGAMENTO = 'silencio_ate_o_pagamento';

/** Tamanho máximo da resposta do turno em que o limite vale: um balão curto. */
export const TAMANHO_DA_RESPOSTA_LIMITADA = 420;

const textoDaRodada = (rodada: readonly MensagemDaConversa[]): string => rodada.map((m) => m.body ?? '').join('\n');

/**
 * A conversa gratuita acabou? `limite` = quantas rodadas não comerciais o agente responde de graça depois da
 * oferta. `limite` ausente, zero ou negativo desliga a regra.
 */
/**
 * A última pergunta de quem atende era sobre PAGAR ("Quer que eu te mande o Pix de R$ 60 agora?"). O que a pessoa
 * responde a isso é a venda acontecendo, mesmo que seja "não sei ainda" ou "tudo bem". Medido em 12/10/2026: três
 * respostas a uma oferta nova ficaram sem resposta porque a rodada, sozinha, não tinha palavra de compra.
 */
const PERGUNTA_DE_PAGAMENTO = /(\bpix\b|r\$|\bpagar|\bpagamento|\bcart[ãa]o|\bboleto|\blink\b|\bvalor\b)[^?.!\n]*\?\s*$/i;

interface Rodada {
  texto: string;
  /** A fala de quem atende logo antes desta rodada. */
  anterior: string;
}

/** A fala termina em pergunta (com emoji ou reticências depois do ponto de interrogação). */
const PERGUNTOU = /\?[\s\p{Extended_Pictographic}\uFE0F\u200D.…]*$/u;

const rodadaComercial = (r: Rodada): boolean => COMERCIAL.test(r.texto) || PERGUNTA_DE_PAGAMENTO.test(r.anterior.trim());

/** De onde a conversa gratuita começa a contar: o valor dito (a oferta) ou a cobrança enviada (chave, link, código). */
export type Ancora = 'preco' | 'cobranca';
const MARCA_DA_ANCORA: Record<Ancora, (corpo: string) => boolean> = { preco: (c) => PRECO_DITO.test(c), cobranca: trazCobranca };

/** A chave, o link ou o código de pagamento já saiu nesta conversa? */
export const cobrancaFeita = (mensagens: readonly MensagemDaConversa[]): boolean =>
  mensagens.some((m) => m.direction === 'outbound' && trazCobranca(m.body ?? ''));

/** As rodadas da pessoa depois da âncora, na ordem; `aberta` é a que este turno responde (ou `null`). */
function rodadasDepoisDaOferta(mensagens: readonly MensagemDaConversa[], ancora: Ancora = 'preco'): { respondidas: Rodada[]; aberta: Rodada | null } | null {
  const oferta = mensagens.findIndex((m) => m.direction === 'outbound' && MARCA_DA_ANCORA[ancora](m.body ?? ''));
  if (oferta === -1) return null;
  const respondidas: Rodada[] = [];
  let anterior = mensagens[oferta]!.body ?? '';
  let atual: MensagemDaConversa[] = [];
  let anteriorDaAtual = anterior;
  for (let i = oferta + 1; i < mensagens.length; i++) {
    const m = mensagens[i]!;
    if (m.direction === 'inbound') {
      if (atual.length === 0) anteriorDaAtual = anterior;
      atual.push(m);
    } else {
      if (atual.length > 0) {
        respondidas.push({ texto: textoDaRodada(atual), anterior: anteriorDaAtual });
        atual = [];
      }
      anterior = m.body ?? '';
    }
  }
  return { respondidas, aberta: atual.length > 0 ? { texto: textoDaRodada(atual), anterior: anteriorDaAtual } : null };
}

/**
 * Quantas rodadas NÃO comerciais o agente já respondeu depois da oferta — ou `null` quando a regra não se aplica
 * a este turno (oferta ainda não feita, ninguém escreveu, ou a rodada atual é comercial ou de risco).
 */
export function rodadasGratuitasRespondidas(mensagens: readonly MensagemDaConversa[], ancora: Ancora = 'preco'): number | null {
  const r = rodadasDepoisDaOferta(mensagens, ancora);
  if (r === null || r.aberta === null) return null;
  if (RISCO.test(r.aberta.texto) || rodadaComercial(r.aberta)) return null;
  return r.respondidas.filter((x) => !rodadaComercial(x)).length;
}

export function conversaGratuitaEsgotada(mensagens: readonly MensagemDaConversa[], limite: number | null | undefined, ancora: Ancora = 'preco'): boolean {
  if (!limite || limite <= 0) return false;
  const gratuitas = rodadasGratuitasRespondidas(mensagens, ancora);
  return gratuitas !== null && gratuitas >= limite;
}

/**
 * A conversa gratuita ENCERROU: no limite a agente já mandou a despedida (`blocoDaConversaGratuitaEsgotada`), e daqui em
 * diante a rodada que não é comercial fica sem resposta até ela pagar ou falar de pagar. Decisão do dono, 09/12/2026:
 * "leads que estão há muito tempo só conversando e não vendendo também devem sair até pagar". Reverte o "nunca em
 * silêncio" de 01/11 só para quem já passou do limite: a rodada comercial (valor, Pix, comprovante, "quero") e a de
 * risco seguem respondidas, porque `rodadasGratuitasRespondidas` devolve `null` para elas.
 */
export function conversaGratuitaEncerrada(mensagens: readonly MensagemDaConversa[], limite: number | null | undefined, ancora: Ancora = 'preco'): boolean {
  if (!limite || limite <= 0) return false;
  // Quem pergunta escuta a resposta (dono, 18/12/2026: "não pode parar de supetão"). A despedida nunca termina em
  // pergunta; se a última fala nossa perguntou (um retorno, uma oferta), este turno responde — e, no limite, é a
  // despedida com a oferta que sai, não o silêncio.
  const aberta = rodadasDepoisDaOferta(mensagens, ancora)?.aberta;
  if (aberta && PERGUNTOU.test(aberta.anterior.trim())) return false;
  const gratuitas = rodadasGratuitasRespondidas(mensagens, ancora);
  return gratuitas !== null && gratuitas > limite;
}

/**
 * Ela acabou de dizer não ou "sem dinheiro" (`emPausaDaOferta`): o valor recusado não volta por um tempo, e a oferta
 * vira o passo menor. Era "a agente falou um valor nas últimas 16 h" — um relógio que segurava a venda de quem não
 * tinha recusado nada.
 */
export function pausaDepoisDoNao(mensagens: readonly MensagemDaConversa[], agora: Date = new Date()): boolean {
  return emPausaDaOferta(mensagens, agora);
}

/**
 * DEPOIS DO NÃO: a oferta recusada sai da mesa, e a próxima já pode ser OUTRA, com desejo antes do preço. Decisão do
 * dono, 01/12/2026: "primeiro faz a oferta principal e depois entende se a pessoa vai comprar ou não; o lead não quis, daí
 * já pode ofertar outra coisa, como pergunta nova, sinastria, gerando desejo antes com o contexto da pessoa; esperar 24 h
 * é burrice". Era "neste turno NÃO ofereça nada" por um dia (28/11/2026), que veio de um caso real que continua barrado
 * aqui: a cliente que disse "não tenho dinheiro" ouviu o MESMO trabalho de R$ 130 mais quatro vezes.
 * `outras` = os nomes do que está à venda além da oferta principal.
 */
export function blocoDaPausaDaVenda(emPausa: boolean, outras: readonly string[] = []): string {
  if (!emPausa) return '';
  const lista = outras.length > 0 ? outras.join(', ') : null;
  return [
    '',
    '',
    'DEPOIS DO NÃO (VALE PARA ESTE TURNO, ABAIXO DO CUIDADO E DO PEDIDO DELA)',
    '- Ela disse há pouco que não quer ou que está sem dinheiro. A oferta que ela recusou SAI DA MESA: não repita esse produto nem esse valor, nem "quando der, guarda um pouquinho".',
    lista
      ? `- Na mesma conversa, ofereça OUTRA coisa, uma só, a que mais responde ao que ela contou: ${lista}. Primeiro o desejo, com as palavras e a história dela (o que ela ganha, como vai ser ter essa resposta); o preço só no fim, e termine perguntando se ela quer. Se ela disse que está sem dinheiro, vá na mais barata.`
      : '- Se o roteiro tem outra oferta, menor, que responda ao que ela contou, apresente UMA, com o desejo antes do preço.',
    '- Se ela disser não também a essa, aceite sem insistir e siga a conversa dela neste turno.',
    '- Se ELA perguntar um valor, pedir a chave ou disser que quer, responda normalmente.',
  ].join('\n');
}

/**
 * O bloco do turno em que a conversa gratuita chega ao limite: a DESPEDIDA até o pagamento. É a última resposta a uma
 * rodada que não é comercial (ver `conversaGratuitaEncerrada`). `caminhos` = os nomes do que está à venda.
 */
export function blocoDaConversaGratuitaEsgotada(esgotada: boolean, caminhos: readonly string[], _emPausa = false): string {
  if (!esgotada) return '';
  const lista = caminhos.length > 0 ? caminhos.join(', ') : 'o trabalho';
  return [
    '',
    '',
    'ATÉ O PAGAMENTO (VALE PARA ESTE TURNO, ABAIXO DO CUIDADO E DO PEDIDO DELA; VENCE A REGRA DE TERMINAR EM PERGUNTA)',
    '- Esta pessoa já recebeu a leitura, a oferta e a chave para pagar, conversou bastante e não pagou nem disse o dia. Esta é a ÚLTIMA resposta antes do pagamento: depois dela, você só volta a falar quando ela pagar ou falar de pagar.',
    `- UMA mensagem só, de até ${TAMANHO_DA_RESPOSTA_LIMITADA} caracteres: acolha em meia frase o que ela disse; diga com carinho que daqui pra frente o seu acompanhamento é de quem começa o trabalho (${lista}); e que, quando ela quiser começar, é só te dizer o que cabe pra ela hoje de entrada, que você firma o nome dela no mesmo dia.`,
    '- NÃO termine em pergunta, NÃO aconselhe, NÃO releia as cartas, NÃO passe gesto, vela nem simpatia, e NÃO diga que vai chamá-la depois.',
    '- Se ela pedir para parar ou para não ser procurada, pare.',
  ].join('\n');
}

/**
 * A DESPEDIDA QUE PERGUNTA NÃO SAI. 18/12/2026: no turno da despedida o bloco dizia "NÃO termine em pergunta", e o modelo
 * escreveu "E o seu pai, como passou a noite? Tomou o remédio direito?" — conversa nova, sem oferta, e a próxima resposta
 * dela cairia no silêncio. Instrução em texto não segurou; o envio recusa e o modelo reescreve a despedida.
 */
export function despedidaQuePergunta(corpo: string | null | undefined, turnoDaDespedida: boolean, caminhos: readonly string[] = []): string | null {
  if (!turnoDaDespedida || !PERGUNTOU.test((corpo ?? '').trim())) return null;
  const lista = caminhos.length > 0 ? caminhos.join(', ') : 'o trabalho';
  return (
    'Envio recusado: este é o turno da DESPEDIDA até o pagamento e a mensagem termina em pergunta. Reescreva em UMA ' +
    `mensagem curta, sem pergunta: acolha em meia frase o que ela disse; diga com carinho que daqui pra frente o seu ` +
    `acompanhamento é de quem começa o trabalho (${lista}); e que, quando ela quiser começar, é só te dizer o que cabe ` +
    'pra ela hoje de entrada, que você firma o nome dela no mesmo dia.'
  );
}

/**
 * QUEM COMPROU POUCO NÃO GANHA CONVERSA SEM FIM (18/12/2026). Até aqui a tag `pago` tirava a pessoa da régua para sempre:
 * pagou R$ 27 uma vez, conversa ilimitada. Medido em 45 dias: 3 compradoras de R$ 27 custaram R$ 17 de IA cada, com 736
 * balões depois da última compra; 35 gastaram mais de 10% do que pagaram. Quem pagou no total MENOS que o trabalho
 * principal volta à régua, contando só o que veio depois da última compra, passada a carência da entrega. Quem comprou o
 * principal (ou mais) segue de fora — e quem tem acompanhamento valendo, quem chama já exclui.
 */
export const CARENCIA_DEPOIS_DA_COMPRA_MS = 48 * 3_600_000;

export function franquiaDeQuemComprouPouco(e: {
  totalPagoCents: number;
  ultimaCompra: Date | null;
  precoPrincipalCents: number;
  agora: Date;
}): Date | null {
  if (e.ultimaCompra === null || e.totalPagoCents <= 0 || e.precoPrincipalCents <= 0) return null;
  if (e.totalPagoCents >= e.precoPrincipalCents) return null;
  if (e.agora.getTime() - e.ultimaCompra.getTime() < CARENCIA_DEPOIS_DA_COMPRA_MS) return null;
  return e.ultimaCompra;
}

/** As falas depois de um instante (`sent_at`); sem instante, todas. Pura. */
export function falasDesde<T extends MensagemDaConversa>(mensagens: readonly T[], desde: Date | null): readonly T[] {
  if (desde === null) return mensagens;
  return mensagens.filter((m) => m.sent_at !== undefined && new Date(m.sent_at).getTime() > desde.getTime());
}

/**
 * HORA DE COBRAR: ela passou do limite depois do valor, mas a chave ainda não saiu. Ninguém fica sem resposta antes de
 * ser cobrado (decisão do dono, 11/12/2026): neste turno a cobrança sai, e quem disser o dia segue atendida.
 */
export function blocoDaHoraDeCobrar(horaDeCobrar: boolean, caminhos: readonly string[]): string {
  if (!horaDeCobrar) return '';
  const lista = caminhos.length > 0 ? caminhos.join(', ') : 'o trabalho';
  return [
    '',
    '',
    'HORA DE COBRAR (VALE PARA ESTE TURNO, ABAIXO DO CUIDADO E DO PEDIDO DELA)',
    `- Ela já ouviu o valor e segue conversando sem fechar, e a cobrança ainda não saiu. Neste turno, acolha em meia frase o que ela disse e cobre: pergunte o que cabe pra ela hoje de entrada para começar (${lista}) e mande a chave Pix.`,
    '- Se ela disser que paga depois, pergunte o dia certo; com o dia combinado, siga com ela.',
    '- NÃO aconselhe, NÃO releia as cartas e NÃO passe gesto neste turno.',
    '- Se ela pedir para parar ou para não ser procurada, pare.',
  ].join('\n');
}
