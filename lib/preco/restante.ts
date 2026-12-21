/**
 * O RESTANTE DE QUEM JÁ PAGOU A ENTRADA.
 *
 * Medido em produção em 31/10/2026: quem pagou entrada recebia, no dia combinado, o Pix do valor cheio.
 * O agente escrevia "o restante de R$ 70", usava o link do produto, e o envio trocava o link pela cobrança
 * daquele link: R$ 130. Não há link para um valor qualquer, por isso é marca e não link, como na entrada, e
 * o modelo nunca escolhe o valor.
 *
 * O valor vem do retorno combinado (`payload.restante_cents`, ou o que o agente escreveu nele) e, quando o
 * retorno não diz, da conta entre o valor de venda e o que entrou no livro de receita. Sem nada pago, não
 * há restante: é uma venda comum.
 *
 * Pura. Quem lê o banco é `buscaRestanteCombinado`, em `lib/followup/retorno-pg.ts`.
 */
import { reais } from "./tipos";

/** O nome da marca que o agente escreve para pedir o Pix do restante: `[[PIX: Restante]]`. */
export const MARCA_DO_RESTANTE = "Restante";

/** O `metadata.extra` da cobrança: o aviso de pagamento registra a receita sem iniciar outra entrega. */
export const EXTRA_DO_RESTANTE = "restante";

const VALOR_NO_TEXTO = /restante\s+(?:de\s+)?R\$\s*(\d{1,5})(?:[.,](\d{2}))?/i;
const NA_MARCA = /\[\[\s*PIX\s*:\s*restante\s*\]\]/i;

export const temMarcaDoRestante = (corpo: string): boolean => NA_MARCA.test(corpo);

export function restanteEscritoNoRetorno(texto: string): number | null {
  const achado = VALOR_NO_TEXTO.exec(texto);
  if (achado === null) return null;
  return Number(achado[1]) * 100 + Number(achado[2] ?? 0);
}

export function restanteDoCombinado(e: {
  /** `payload.restante_cents`, quando o retorno guardou o valor. */
  guardadoCents: number | null;
  /** O motivo e a promessa do retorno, nas palavras do agente. */
  texto: string;
  listPriceCents: number;
  /** O que entrou pelo produto principal, sem as cobranças avulsas. */
  pagoCents: number;
}): number | null {
  if (e.pagoCents <= 0 || e.pagoCents >= e.listPriceCents) return null;
  const dito = e.guardadoCents ?? restanteEscritoNoRetorno(e.texto) ?? e.listPriceCents - e.pagoCents;
  return dito > 0 && dito < e.listPriceCents ? dito : null;
}

/**
 * O restante de quem pagou a entrada SEM retorno marcado. Medido em 09/12/2026: de 98 entradas em 30 dias, só 37
 * tinham o retorno do restante, e as outras 61 receberam o trabalho inteiro pela entrada. Decisão do dono no mesmo
 * dia: o trabalho só segue com o pagamento. Valor igual a um degrau da escada é venda fechada, não entrada. Conta só cobrança de TRABALHO (o nome de um dos trabalhos) e o Pix sem
 * produto ("Pix pela chave"), e só quando há ao menos um trabalho: quem comprou só a Oração dos Sonhos não deve
 * restante de trabalho nenhum. O Pix do restante (`metadata.extra = restante`) desconta do que falta.
 */
export function restanteSemRetorno(
  cobrancas: ReadonlyArray<{ produto: string | null; centavos: number; extra: string | null }>,
  trabalhos: readonly string[],
  listPriceCents: number,
  /** Os degraus da escada: pagar um deles é venda fechada naquele valor, não entrada. */
  degrausCents: readonly number[] = [],
): number | null {
  // O Pix do restante desconta o que falta: pago em partes, ele segue em aberto até fechar (Raimunda, 09/12/2026).
  const doRestante = cobrancas.filter((c) => c.extra === EXTRA_DO_RESTANTE).reduce((s, c) => s + c.centavos, 0);
  const nomes = trabalhos.map((t) => t.toLowerCase());
  const deTrabalho = (p: string | null) => {
    const n = (p ?? "").toLowerCase();
    return n === "trabalho espiritual" || nomes.some((t) => n.startsWith(t));
  };
  const principais = cobrancas.filter((c) => c.extra === null);
  if (!principais.some((c) => deTrabalho(c.produto))) return null;
  const pago = principais
    .filter((c) => deTrabalho(c.produto) || (c.produto ?? "").toLowerCase().startsWith("pix pela chave"))
    .reduce((s, c) => s + c.centavos, 0);
  if (doRestante === 0 && degrausCents.includes(pago)) return null;
  const falta = listPriceCents - pago - doRestante;
  return pago > 0 && falta > 0 ? falta : null;
}

/**
 * Os degraus que a conversa chamou de ENTRADA, amarrados ao valor: "entrada de R$ 50", "R$ 50 (Entrada)", "entra com
 * R$ 50" ou "restante de R$ 80" (lista − degrau). Esses deixam de fechar a venda. Medido em 19/12/2026 (Pedro): "uma
 * entrada de R$ 50 … ficam R$ 80 de restante", e os R$ 50 caíam no degrau de R$ 50 — sem restante, as três noites saíram
 * pela entrada. A menção solta ("dá pra começar com uma entrada e o restante depois") não tira degrau nenhum: em 30 dias,
 * 6 de 25 conversas com degrau pago só tinham essa oferta genérica. Pura.
 */
export function degrausSemEntradaDita(
  falas: ReadonlyArray<{ direction: string; body?: string | null }>,
  listPriceCents: number,
  degrausCents: readonly number[],
): number[] {
  const dela = falas.filter((f) => f.direction === "outbound").map((f) => f.body ?? "");
  const valor = (cents: number) => `\\*?R\\$\\s?${cents / 100}(?:,00)?\\*?(?![\\d,])`;
  return degrausCents.filter((d) => {
    if (d % 100 !== 0 || (listPriceCents - d) % 100 !== 0 || d >= listPriceCents) return true;
    const pago = valor(d);
    const falta = valor(listPriceCents - d);
    const dita = new RegExp(
      `\\bentrada\\s+de\\s+${pago}|${pago}\\s*\\(\\s*entrada\\s*\\)|\\bentra\\s+com\\s+${pago}|\\brestante\\s+(?:de\\s+)?${falta}|${falta}\\s+de\\s+restante\\b|${falta}\\s*\\(\\s*restante\\s*\\)`,
      "i",
    );
    return !dela.some((b) => dita.test(b));
  });
}

/**
 * A fala diz que o RESTANTE foi pago ("o seu pagamento do restante caiu aqui"). Medido em 20/12/2026 (Carmen): a entrada de
 * R$ 65 registrada à mão foi lida como o restante de R$ 65, e a segunda noite e o fechamento saíram sem o restante. Pura.
 */
const RESTANTE_PAGO =
  /\brestante\b[^.!?\n]{0,40}\b(?:caiu|chegou|entrou|compensou|foi pago|est[áa] pago|foi acertado|est[áa] acertado|quitad[oa]|confirmad[oa])\b|\b(?:caiu|chegou|entrou|recebi|confirmei)\b[^.!?\n]{0,30}\brestante\b/i;
const RESTANTE_ESPERA = /\b(?:assim que|quando|se|ainda n[ãa]o|n[ãa]o|depois que|logo que)\b[^.!?\n]{0,40}\b(?:caiu|cair|chegou|chegar|entrou|entrar|pago|pagar|acertad[oa]|acertar|confirm)/i;

export function anunciaRestantePago(corpo: string): boolean {
  return corpo.split(/(?<=[.!?\n])/).some((frase) => !RESTANTE_ESPERA.test(frase) && RESTANTE_PAGO.test(frase));
}

export function recusaDoRestanteAnunciado(restanteCents: number): string {
  return (
    `Envio recusado: o restante de ${reais(restanteCents)} NÃO foi pago — o registro de pagamentos ainda mostra esse valor em aberto. ` +
    `O pagamento que entrou foi a ENTRADA. NÃO diga que o restante caiu e NÃO passe a próxima noite nem o fechamento. ` +
    `Se ela disse que pagou o restante, peça o comprovante para conferir.`
  );
}

export function blocoDoRestante(restanteCents: number | null): string {
  if (restanteCents === null) return "";
  const r = reais(restanteCents);
  return [
    "",
    "",
    `RESTANTE EM ABERTO (ESTE BLOCO VENCE O BLOCO DE PREÇO NESTE TURNO)`,
    `Esta pessoa já pagou a entrada. Falta só ${r}, e esse é o único valor do trabalho que você pode cobrar dela.`,
    `Para cobrar, escreva sozinha em um balão a marca [[PIX: ${MARCA_DO_RESTANTE}]]: o sistema troca a marca pelo código do Pix de ${r}.`,
    `NÃO envie link de pagamento do trabalho, NÃO fale do valor cheio e NÃO ofereça desconto.`,
    `Se ela disser que não pode pagar agora, acolha e combine outro dia, sem pressão.`,
  ].join("\n");
}

/**
 * O valor do restante que a própria mensagem diz ("a cobrança do restante de *R$ 40*"). Medido em 21/12/2026 (Nicinha):
 * a mensagem dizia restante de R$ 40 e levava o link do trabalho de R$ 130, que virou "Pra pagar no Pix (*R$ 130*)".
 * Sem restante no registro, a trava do link do valor cheio não valia. Pura.
 */
export function restanteDitoNaMensagem(corpo: string): number | null {
  const achado = /\brestante\s+(?:de\s+)?\*?R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/i.exec(corpo);
  if (!achado) return null;
  return Number(achado[1]!.replace(/\./g, "")) * 100 + Number(achado[2] ?? 0);
}
