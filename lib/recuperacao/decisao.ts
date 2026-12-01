/**
 * RECUPERAÇÃO DE SILÊNCIO — as duas decisões, puras (sem banco, sem relógio próprio).
 */
import type { Recuperacao } from "./config";

const MIN = 60_000;
const HORA = 60 * MIN;
/** Folga antes do fechamento: mensagem enfileirada com menos que isso arrisca sair com o prazo vencido. */
export const FOLGA_DO_FECHAMENTO_MS = 5 * MIN;
/** Quanto à frente a decisão olha para saber se a faixa de envio está prestes a fechar. */
const OLHAR_A_FRENTE_MS = 10 * MIN;

export interface SilencioDaConversa {
  /** Quando o agente falou por último ANTES de começar a recuperar (o início do silêncio). */
  silencioDesde: Date;
  /** Chamadas de recuperação já feitas neste silêncio. */
  feitas: number;
  /** Quando saiu a última chamada; `null` se nenhuma. */
  ultimaEm: Date | null;
}

/**
 * Qual chamada fazer agora. Devolve o NÚMERO do passo (1 = primeiro) ou `null`.
 *
 * Uma por vez, mesmo com atraso: se o worker ficou fora e dois passos venceram juntos, sai só o próximo,
 * e o seguinte espera o intervalo que a configuração previa entre os dois. Sem isso a pessoa receberia
 * duas cobranças no mesmo minuto.
 */
export function decidirPasso(r: Recuperacao, s: SilencioDaConversa, agora: Date): number | null {
  const proximo = s.feitas;
  const minutos = r.steps_minutes[proximo];
  if (minutos === undefined) return null;
  if (agora.getTime() - s.silencioDesde.getTime() < minutos * MIN) return null;
  if (s.ultimaEm !== null) {
    const intervalo = (minutos - (r.steps_minutes[proximo - 1] ?? 0)) * MIN;
    if (agora.getTime() - s.ultimaEm.getTime() < intervalo) return null;
  }
  return proximo + 1;
}

export interface JanelaComRetorno {
  /** Quando o prazo de conversa livre do canal acaba (última mensagem do cliente + 24 h). */
  fechaEm: Date;
  /** Para quando o cliente combinou o retorno. */
  retornoEm: Date;
  /** Já saiu a mensagem de manter aberta neste prazo? */
  jaEnviada: boolean;
}

/**
 * Mandar agora a mensagem que mantém a conversa aberta?
 *
 * `proximaAbertura(instante)` é a faixa de horário própria do follow-up: `null` = pode enviar naquele
 * instante; uma data = só a partir dela. Quando as últimas horas do prazo caem inteiras fora da faixa
 * (prazo que fecha de madrugada), a mensagem sai no ÚLTIMO momento em que a faixa ainda está aberta —
 * esperar o horário "certo" seria perder a conversa.
 */
export function decidirManterJanela(
  r: Recuperacao,
  j: JanelaComRetorno,
  agora: Date,
  proximaAbertura: (instante: Date) => Date | null,
): boolean {
  if (!r.keep_window.enabled || j.jaEnviada) return false;
  const limite = j.fechaEm.getTime() - FOLGA_DO_FECHAMENTO_MS;
  if (agora.getTime() >= limite) return false;
  // Retorno dentro do prazo: o próprio retorno agendado fala com a pessoa a tempo.
  if (j.retornoEm.getTime() <= j.fechaEm.getTime()) return false;
  if (proximaAbertura(agora) !== null) return false;

  const alvo = j.fechaEm.getTime() - r.keep_window.hours_before_close * HORA;
  if (agora.getTime() >= alvo) return true;

  // Ainda cedo. Só antecipa se a faixa está para fechar e não reabre antes de o prazo vencer.
  const reabre = proximaAbertura(new Date(agora.getTime() + OLHAR_A_FRENTE_MS));
  return reabre !== null && reabre.getTime() >= limite;
}

function duracao(ms: number): string {
  const min = Math.max(1, Math.round(ms / MIN));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  return h === 1 ? "1 hora" : `${h} horas`;
}

/** Silêncio a partir do qual a ÚLTIMA chamada oferece a saída. Antes disso a pessoa ainda está na conversa. */
const SILENCIO_PARA_OFERECER_SAIDA_MS = 60 * MIN;
/** A partir desta chamada, com este silêncio, a pessoa já deixou passar uma retomada: a saída vai junto. */
const PASSO_DA_SAIDA = 2;
const SILENCIO_DA_SAIDA_ANTECIPADA_MS = 60 * MIN;

/**
 * A chamada oferece a saída (botões "Quero continuar" / "Parar atendimento")? Da 2ª chamada em diante, com 1 hora
 * de silêncio. Decisão do dono, 01/12/2026, depois de os números caírem por Uso Aceitável em 30/11: quem não
 * respondeu à 1ª retomada recebe a saída fácil em vez de bloquear. A 1ª chamada, onde está a venda, segue sem.
 *
 * Medido em 28/11/2026 (7 dias, um agente de vendas): depois da 1ª chamada só 13% somem de vez; depois da 3ª,
 * 57%, e da 4ª, 71% — e essas chamadas levam as ofertas de valor. A saída só saía na última, quando quem ia
 * bloquear já tinha bloqueado. Bloqueio derruba a qualidade do número; "Parar atendimento" não. As 1ª e 2ª
 * chamadas, onde está a venda, seguem sem convite.
 *
 * Toda chamada oferecia, inclusive a de 3 minutos. Medido em produção em 10/10/2026: 559 mensagens
 * num dia terminando com o convite, no meio de venda ("conseguiu abrir o link? … é só responder SAIR"),
 * e 21 pessoas que estavam conversando responderam a palavra e ficaram bloqueadas. Quem está há minutos
 * sem responder não pediu para sair — e convidar a sair a cada cobrança ensina a sair. Pedido espontâneo
 * de descadastro segue valendo em qualquer mensagem (`lib/opt-out/deteccao.ts`); o que mudou é só
 * quando NÓS oferecemos.
 */
export function ofereceSaida(passo: number, total: number, silencioMs: number): boolean {
  if (silencioMs < SILENCIO_PARA_OFERECER_SAIDA_MS) return false;
  return passo >= total || (passo >= PASSO_DA_SAIDA && silencioMs >= SILENCIO_DA_SAIDA_ANTECIPADA_MS);
}

/** Com a saída, o sistema põe os botões sob a mensagem; o agente não os descreve. */
const AVISO_DOS_BOTOES =
  "o sistema acrescenta por conta própria a forma de responder (os botões \"Quero continuar\" e \"Parar atendimento\"), " +
  "então NÃO descreva botões, NÃO escreva SAIR e não ensine palavra nenhuma para responder. ";

/** O que o agente lê ao ser acordado para uma chamada de recuperação. */
export function motivoDoPasso(
  passo: number,
  total: number,
  silencioMs: number,
  ofertaCents: number | null = null,
  /** A oferta pequena de pé na conversa (`ofertaAtivaDaConversa`): o lembrete retoma ela, e só ela. */
  ofertaDePe: { nome: string; cents: number } | null = null,
): string {
  const comBotoes = ofereceSaida(passo, total, silencioMs);
  if (ofertaDePe !== null) {
    const valor = `R$ ${ofertaDePe.cents % 100 === 0 ? ofertaDePe.cents / 100 : (ofertaDePe.cents / 100).toFixed(2).replace(".", ",")}`;
    return (
      `recuperação de silêncio, chamada ${passo} de ${total}: a última oferta foi ${ofertaDePe.nome}, por ${valor}, e o cliente ` +
      `não respondeu há ${duracao(silencioMs)}. Escreva UMA mensagem curta, pelo nome, ligada ao que ela contou, retomando só essa ` +
      "oferta. NÃO fale do trabalho, NÃO diga outro valor, NÃO pergunte quanto cabe, NÃO envie link nem chave, NÃO invente prazo e " +
      `NÃO pergunte se ela quer parar. ${comBotoes ? AVISO_DOS_BOTOES : ""}Se a conversa já tinha terminado, ou se o cliente pediu para não ser procurado, não envie nada`
    );
  }
  if (ofertaCents !== null) {
    const valor = `R$ ${ofertaCents % 100 === 0 ? ofertaCents / 100 : (ofertaCents / 100).toFixed(2).replace(".", ",")}`;
    return (
      `recuperação de silêncio, chamada ${passo} de ${total}: o cliente ouviu o valor e não respondeu há ${duracao(silencioMs)}. ` +
      `Nesta chamada você tem um valor novo para oferecer: ${valor}. Escreva UMA mensagem curta, pelo nome: diga que conseguiu ` +
      `deixar o trabalho dela por ${valor}, uma vez só, e pergunte se ela quer que você mande o Pix agora. NÃO envie link nem ` +
      "código nesta mensagem, NÃO diga outro valor, NÃO invente prazo nem diga que é a última vaga, e NÃO pergunte se ela quer " +
      `parar. ${comBotoes ? AVISO_DOS_BOTOES : ""}Se o cliente pediu para não ser procurado, não envie nada`
    );
  }
  const saida = comBotoes
    ? "Ela já deixou passar as suas retomadas: termine PERGUNTANDO, com suas palavras e sem pressão, se a pessoa quer " +
      "continuar o atendimento ou prefere parar. Escreva uma mensagem só: " + AVISO_DOS_BOTOES
    : "NÃO pergunte se a pessoa quer parar, não ofereça descadastro e não peça para responder SAIR: ela está " +
      "no meio da conversa, e esse convite a tira dela. ";
  return (
    `recuperação de silêncio, chamada ${passo} de ${total}: o cliente não respondeu à sua última mensagem há ` +
    `${duracao(silencioMs)}. Retome de onde a conversa parou com UMA mensagem curta e natural, ligada ao último ` +
    "assunto, que seja fácil de responder. Não repita o que já disse, NÃO avance para a próxima etapa (próxima carta, síntese, " +
    "trabalho, valor ou chave: elas esperam a resposta dela), não pressione e não invente urgência nem " +
    `novidade. ${saida}Se a conversa já tinha terminado, ou se o cliente pediu para não ser procurado, não envie nada`
  );
}

/**
 * O passo que PERGUNTA QUANTO CABE (`step_asks_amount`). A pergunta usa "quanto cabe" de propósito: é a forma que o
 * turno seguinte reconhece para ler um número solto ("80") como o valor que a pessoa tem (`valorQueAPessoaTem`).
 */
export function motivoDoPassoQuantoCabe(passo: number, total: number, silencioMs: number): string {
  const comBotoes = ofereceSaida(passo, total, silencioMs);
  return (
    `recuperação de silêncio, chamada ${passo} de ${total}: o cliente ouviu o valor e não respondeu há ${duracao(silencioMs)}; ` +
    "se você mandou um código Pix, ele já venceu. Escreva UMA mensagem curta, pelo nome, que termine com esta pergunta: " +
    '"quanto cabe pra você hoje?" — e diga que dá pra começar com uma parte e acertar o restante depois. NÃO diga valor ' +
    "nenhum, NÃO envie link nem código, NÃO pergunte se conseguiu copiar o código, NÃO invente prazo nem vaga e NÃO " +
    `pergunte se ela quer parar. ${comBotoes ? AVISO_DOS_BOTOES : ""}Se o cliente pediu para não ser procurado, não envie nada`
  );
}

/** O que o agente lê ao ser acordado para manter a conversa aberta até a data combinada. */
export function motivoDeManterJanela(retornoEm: Date, restanteMs: number): string {
  return (
    `manter a conversa aberta: o cliente combinou retorno para ${retornoEm.toISOString()}, e este canal só permite ` +
    `mensagem livre por 24 horas depois da última mensagem dele — faltam cerca de ${duracao(restanteMs)}. Mande UMA ` +
    "mensagem curta que peça uma resposta simples, ligada ao que ele contou e ao que ficou combinado (por exemplo, " +
    "confirmar que o combinado continua de pé), para a conversa seguir aberta até a data. Se você já mandou uma " +
    "mensagem assim nos dias anteriores, não repita a mesma frase nem a mesma pergunta. Diga a verdade sobre o " +
    "motivo do contato; não invente novidade nem urgência, não puxe assunto novo e não antecipe a oferta. Se o " +
    "cliente pediu para não ser procurado antes da data, não envie nada"
  );
}
