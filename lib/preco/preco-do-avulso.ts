/**
 * O PREÇO CHEIO DE UM PRODUTO À PARTE NÃO É ENTRADA DO TRABALHO.
 *
 * Medido em 01/01/2027: a agente ofereceu o Código da Conexão por R$ 67, a cliente respondeu "até eu tenho R$ 67" e
 * ouviu "você entra com R$ 67 agora e o restante de R$ 63 a gente acerta depois" — uma dívida que não existe, sobre o
 * trabalho de R$ 130 que ela já tinha pago. Foram 7 das 57 entradas fechadas em 14 dias.
 *
 * Pura.
 */
import { nomesDoExtra } from "./extras";
import type { Extra, PricingConfig } from "./tipos";
import { reais } from "./tipos";
import { valoresDitos } from "./valor-do-extra";

/** Falas que fecham a entrada citam o valor dela, não o preço de um produto. */
const FALA_DE_ENTRADA = /\bentrada\b|\bentra\s+com\b|\brestante\b/i;
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * O valor que ela disse é o preço do produto à parte que está de pé na conversa? Vale a última fala da agente com um
 * preço: a que diz este valor decide; se antes dela vier o preço do trabalho, o valor é mesmo uma parte dele. Valor que
 * também é degrau do trabalho só conta quando a fala cita o produto pelo nome.
 */
export function ePrecoDoAvulsoDePe(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  extras: readonly Pick<Extra, "name" | "report" | "price_cents">[],
  mensagens: readonly { direction: string; body?: string | null }[],
  ditoCents: number | null,
): boolean {
  if (ditoCents === null) return false;
  const doPreco = extras.filter((e) => e.price_cents === ditoCents);
  if (doPreco.length === 0) return false;
  const doTrabalho = new Set([c.list_price_cents, ...c.steps.map((s) => s.price_cents)]);
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    const m = mensagens[i]!;
    const corpo = m.body ?? "";
    if (m.direction !== "outbound" || FALA_DE_ENTRADA.test(corpo)) continue;
    const valores = valoresDitos(corpo);
    if (valores.includes(ditoCents)) {
      return !doTrabalho.has(ditoCents) || doPreco.some((e) => nomesDoExtra(e).some((n) => semAcento(corpo).includes(n)));
    }
    if (valores.some((v) => doTrabalho.has(v))) return false;
  }
  return false;
}

/** O turno em que ela tem o preço cheio do produto à parte: cobra só ele, sem restante. */
export function blocoDoPrecoDoAvulso(valorCents: number | null): string {
  if (valorCents === null) return "";
  const v = reais(valorCents);
  return [
    "",
    "",
    "ELA TEM O VALOR DO PRODUTO QUE VOCÊ ACABOU DE OFERECER (ESTE BLOCO VENCE O BLOCO DE PREÇO NESTE TURNO)",
    `${v} é o preço CHEIO desse produto, uma vez só. NÃO é entrada do trabalho, não existe restante e ela não fica devendo nada. Não cite outro valor nem ofereça desconto.`,
    "Se ela pode pagar agora, cobre esse produto como está em COBRANÇAS À PARTE. Se ela disse que só consegue em outro dia, aceite o dia dela com carinho e não mande a cobrança agora.",
  ].join("\n");
}
