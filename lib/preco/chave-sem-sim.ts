/**
 * A CHAVE DO TRABALHO SÓ SAI DEPOIS DO SIM. Decisão do dono, 27/12/2026.
 *
 * Medido de 23 a 26/12/2026: em 143 de 626 conversas com preço (23%), a chave Pix foi junto com o primeiro valor, e em
 * cerca de 8 de cada 10 a pessoa não tinha dado sinal nenhum ("viver em paz", "obrigada", "e minha filha"). Uma cliente
 * escreveu "ainda n", "obrigada" e recebeu "Que bênção!" com a chave. O roteiro já mandava perguntar antes.
 *
 * Vale para a PRIMEIRA cobrança do trabalho. Fora daqui (quem chama decide): degrau de negociação, valor combinado com
 * data, retorno agendado e as marcas [[PIX: …]], que têm as travas delas. Pura.
 */
import { trazCobranca } from "@/lib/pagamentos/cobranca-anunciada";

import { ehNaoOuSemDinheiro } from "./pausa-da-oferta";
import { falaPedeAChave } from "./pediu-a-chave";
import { jaPerguntouDoPix } from "./pergunta-do-pix";

type Fala = { direction: string; body?: string | null };

const normal = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** "ainda n", "agora não", "quando eu receber", "vou pensar": quem diz isso não está pagando agora. */
const ADIA =
  /\bainda\s+n(?:ao)?\b|\b(?:agora|hoje)\s+n(?:ao)?\b|^n(?:ao)?(?:[\s,.!]*$|[\s,.!]+(?:muito\s+)?obrigad)|\bprefiro\s+esperar\b|\bvou\s+pensar\b|\bpensar\s+(?:um\s+)?p|\bquando\s+eu\b|\bassim\s+que\s+(?:eu\s+)?receber\b|\bdeixar?\s+(?:eu\s+)?(?:sair|receber|cair)\b|\b(?:semana|mes|ano)\s+que\s+vem\b|\boutro\s+dia\b|\bte\s+(?:procuro|chamo|aviso)\b/;

const SINAL: readonly RegExp[] = [
  // O sim: "sim", "quero sim", "pode mandar", "vamos", "firme hoje". "Quero resolver isso" é desejo, não é sim.
  /^\W*(?:a+h?\s+)?(?:sim+|ss?|aceito|vamos|bora|fechado|claro|com certeza|firm[ae]|manda|mande)\b/,
  /\bquero\s*(?:$|[,.!]|sim\b|muito\b|demais\b|fazer\b|firmar\b|comecar\b|pagar\b|fechar\b|agora\b|hoje\b|(?:o|esse|este)\s+trabalho\b|a\s+abertura\b)/,
  /\bpode\s+(?:ser|sim|mandar?|fazer|firmar|passar|enviar|comecar)\b|\b(?:faz|fazer|faca|firma|firmar)\s+(?:pra|para|p)\s+mim\b/,
  // O pagamento: "pix", "no cartão", "parcela?", "como eu pago".
  /\bpix\b|\bcartao\b|\bboleto\b|\bparcel|\bcomo\s+(?:que\s+)?(?:eu\s+)?(?:pag|fac)/,
  // O valor: "qual o valor", "quanto custa". "Ele nunca me deu valor" fica de fora.
  /\bqua(?:l|is)\b.{0,20}\bvalor|\bvalor\s*\?|^valor$|\b[qk]uanto\s+(?:que\s+)?(?:e|eh|custa|fica|sai|cobra|seria|vai|ta|voce|vc)\b|\bpreco\b|\bcusta\b/,
];

/** "ok", "certo", "👍": só é sim quando responde a uma pergunta de pagamento ou de fechamento. */
const CONCORDA = /^\W*(?:ok(?:ay)?|ta|ta\s+bom|certo|isso|blz|beleza|tanto\s+faz|qualquer\s+um)\W*$|👍|👌/u;
const PERGUNTA_DE_FECHAR =
  /\b(?:pix|cartao|chave|pagar)\b[^?.!\n]*\?|\b(?:quer|posso)\b[^?.!\n]{0,20}\b(?:firm|faz|fac|comec|mand)\w*[^?.!\n]*\?/;

/** A última rodada dela, com a nossa fala logo antes. Nossa fala que saiu por cima da mensagem dela é pulada. */
function ultimaRodada(falas: readonly Fala[]): { dela: string[]; nossa: string } {
  let fim = falas.length;
  while (fim > 0 && falas[fim - 1]!.direction !== "inbound") fim -= 1;
  let inicio = fim;
  while (inicio > 0 && falas[inicio - 1]!.direction === "inbound") inicio -= 1;
  // A reação cita a NOSSA mensagem ("[reação: ❤️ à mensagem "…chave do Pix"]"): só o emoji é dela.
  const semCitacao = (s: string): string => s.replace(/(\[rea[çc][ãa]o:[^"\]]*)"[\s\S]*$/i, "$1");
  return { dela: falas.slice(inicio, fim).map((f) => semCitacao(f.body ?? "")), nossa: normal(falas[inicio - 1]?.body ?? "") };
}

/** Ela disse sim, pediu para pagar ou perguntou o valor? Vale a fala mais nova que diz uma coisa ou outra. */
export function deuSinalDeCompra(falas: readonly Fala[]): boolean {
  const { dela, nossa } = ultimaRodada(falas);
  for (const fala of [...dela].reverse()) {
    const t = normal(fala);
    if (falaPedeAChave(fala)) return true;
    if (ehNaoOuSemDinheiro(fala) || ADIA.test(t)) return false;
    if (SINAL.some((r) => r.test(t)) || (CONCORDA.test(t) && PERGUNTA_DE_FECHAR.test(nossa))) return true;
  }
  return false;
}

/** A recusa quando `corpo` traz o link do trabalho sem o sim dela; `null` quando pode sair. */
export function chaveSemSim(corpo: string, falas: readonly Fala[], links: readonly { url: string }[]): string | null {
  if (!links.some((l) => corpo.includes(l.url))) return null;
  // Chave que já saiu nesta conversa pode voltar: a trava é só da primeira.
  if (falas.some((f) => f.direction === "outbound" && trazCobranca(f.body ?? ""))) return null;
  if (deuSinalDeCompra(falas)) return null;
  return (
    "Ela ainda não disse sim, não pediu para pagar e não perguntou o valor: a cobrança NÃO foi enviada, nem o resto desta mensagem. " +
    "Reescreva SEM o link, sem pedir comprovante e sem comemorar um sim que não veio. Se ela disse não ou que não pode agora, responda só a isso, " +
    "sem falar de pagamento. Se não disse, responda ao que ela falou, diga o valor se ainda não disse, e termine com " +
    (jaPerguntouDoPix(falas) ? '"Prefere no Pix ou no cartão?".' : 'a pergunta que o seu roteiro manda para quem está SEM SINAL DE COMPRA (se ele não trouxer uma: "Posso te mandar a chave do Pix pra você entrar na firmeza de hoje?").')
  );
}
