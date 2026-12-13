/**
 * O VALOR REPETIDO DEPOIS DO "SEM DINHEIRO" — a pausa da oferta (`pausa-da-oferta.ts`) só PEDIA ao modelo para não repetir
 * o valor; nada no envio impedia.
 *
 * Medido em 13/12/2026: Letícia disse "vamos deixar pra dps", "não recebi pagamento" e "só final de mês" e ouviu "R$ 50"
 * mais quatro vezes em 25 minutos, duas delas depois de responder só "Ok". Aroldo combinou juntar R$ 197 na semana e
 * recebeu três mensagens seguidas repetindo "os R$ 197 do Ritual". Quem disse sem dinheiro naquele dia ouvia o valor de
 * novo 1,3 a 1,75 vezes nas 3 h seguintes (0,6 de 06 a 11/12). Repetir preço a quem acabou de dizer que não tem cansa
 * e soa a cobrança — e cobrança insistente é o que vira denúncia de golpe.
 *
 * A regra: depois de um não, de "sem dinheiro" ou de um adiamento ("só no dia 20", "quando eu receber"), o mesmo valor
 * pode ser lembrado UMA vez. Da segunda em diante o envio é recusado e o modelo reescreve sem o valor — a não ser que
 * ELA tenha perguntado o valor ou pedido a chave depois disso. Valor novo (a oferta menor) passa. Pura.
 */
import { falaPedeAChave } from "./pediu-a-chave";
import { ehNaoOuSemDinheiro, PAUSA_NA_CONVERSA_HORAS, type FalaDatada } from "./pausa-da-oferta";

/** Adiamento: ela diz quando vai poder, ou que o dinheiro ainda não entrou. Mais largo que o "sem dinheiro" da régua. */
const ADIAMENTO =
  /deixa(?:r)? (?:pra|para) (?:dps|depois|outro dia|amanh)|n[aã]o recebi|quando (?:eu )?(?:receber|recebo|tiver|o dinheiro (?:entrar|cair)|cair)|m[eê]s que vem|pr[oó]ximo m[eê]s|s[oó] (?:no |na |dia |l[aá] (?:pro|pra) )?(?:dia \d|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo|semana que vem|fim de semana|final de semana)|sal[aá]rio|aposentadoria|(?:vou|vai) (?:juntar|separar|preparar)|sem cr[eé]dito/i;

/** Ela pergunta do valor ou de como pagar: aí o valor pode (e deve) ser dito. */
const PERGUNTA_DE_VALOR = /quanto|valor|pre[cç]o|chave|link|como (?:eu )?(?:pago|fa[cç]o o pix)|pode mandar|manda o pix/i;

const VALOR = /R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,\d{2})?/g;

const valores = (texto: string): number[] => [...texto.matchAll(VALOR)].map((m) => Number(m[1]!.replace(/\./g, "")));

/** A fala é um adiamento ("só dia 20", "quando eu receber", "vamos deixar pra depois"). */
export const ehAdiamento = (texto: string | null | undefined): boolean => !!texto && ADIAMENTO.test(texto);

/**
 * O valor que o corpo repete depois da pausa, ou `null` quando pode sair. `baloesDoTurno` são os balões que este turno já
 * mandou (contam como ditos depois da pausa).
 */
export function valorRepetidoNaPausa(
  mensagens: readonly FalaDatada[],
  corpo: string,
  baloesDoTurno: readonly string[],
  agora: Date = new Date(),
): number | null {
  const noCorpo = valores(corpo);
  if (noCorpo.length === 0) return null;
  const desde = agora.getTime() - PAUSA_NA_CONVERSA_HORAS * 3_600_000;
  let pausaEm = -1;
  mensagens.forEach((m, i) => {
    if (m.direction !== "inbound") return;
    const recente = !m.sent_at || Number.isNaN(Date.parse(m.sent_at)) || Date.parse(m.sent_at) >= desde;
    if (recente && (ehNaoOuSemDinheiro(m.body) || ehAdiamento(m.body))) pausaEm = i;
  });
  if (pausaEm < 0) return null;
  const depois = mensagens.slice(pausaEm + 1);
  // Ela voltou a perguntar do valor ou pediu a chave depois da pausa: a conversa de pagamento é dela.
  if (depois.some((m) => m.direction === "inbound" && (falaPedeAChave(m.body) || PERGUNTA_DE_VALOR.test(m.body ?? "")))) return null;
  const ditos = [...depois.filter((m) => m.direction === "outbound").map((m) => m.body ?? ""), ...baloesDoTurno].flatMap(valores);
  return noCorpo.find((v) => ditos.includes(v)) ?? null;
}

/** O que o modelo lê quando o envio é recusado. */
export function recusaDoValorRepetido(valor: number): string {
  return `Ela já disse que agora não dá (sem dinheiro, não recebeu ou só numa data), e você já lembrou o valor de R$ ${valor} depois disso. Não repita o valor. Reescreva sem preço: responda ao que ela disse agora, com carinho e curto. Se ficou combinado um dia, confirme o dia sem falar de valor. Se ela só respondeu "ok" ou agradeceu, despeça-se com carinho.`;
}
