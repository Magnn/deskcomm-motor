/**
 * O bloco do turno em que a pessoa propôs ENTRADA HOJE + RESTANTE NUMA DATA (`entradaComRestante`).
 *
 * Vai depois do bloco de preço e vence o que ele disser: a escada manda oferecer um valor à vista, e
 * aqui a compra já está fechada em duas partes. O link da entrada vem daqui (o do degrau igual à
 * entrada), e o envio dele vira Pix na conversa quando há conta de Pix conectada. O restante fica com o
 * retorno agendado — o valor dito por ÚLTIMO na mensagem é o que o retorno guarda como combinado.
 */
import type { PricingConfig } from "./tipos";
import { reais } from "./tipos";

export function blocoDaEntrada(
  pricing: Pick<PricingConfig, "steps"> | null | undefined,
  entrada: { entradaCents: number; restanteCents: number } | null,
): string {
  if (!pricing || entrada === null) return "";
  const degrau = pricing.steps.find((s) => s.price_cents === entrada.entradaCents);
  const links = (degrau?.product_links ?? []).map((l) => `  - ${l.name}: ${l.url}`);
  if (links.length === 0 && degrau?.payment_url) links.push(`  - ${degrau.payment_url}`);
  if (links.length === 0) return "";
  const e = reais(entrada.entradaCents);
  const r = reais(entrada.restanteCents);
  return [
    "",
    "",
    `ENTRADA + RESTANTE (ESTE BLOCO VENCE O BLOCO DE PREÇO E O MOTOR 13 NESTE TURNO)`,
    `A pessoa propôs pagar uma parte hoje e o restante em uma data. Isso é venda fechada: ACEITE. Não ofereça outro valor e não peça o valor cheio. A cobrança da entrada sai pela chave Pix; o link de cartão no valor da entrada só vai se ela pedir cartão.`,
    `A entrada é ${e} hoje e o restante é ${r} na data que ela disse. O total não muda.`,
    `Faça, nesta ordem, numa resposta só:`,
    `1. Um balão confirmando, com o restante dito POR ÚLTIMO: "Combinado, [nome]. Você entra com ${e} hoje, e o restante de ${r} fica para o dia [data que ela disse]."`,
    `2. Um balão dizendo que o pagamento da entrada vai agora, e que no banco aparece o nome da empresa de pagamentos.`,
    `3. O link da entrada do trabalho dela, SOZINHO em um balão (o sistema acrescenta o Pix desse valor):`,
    ...links,
    `4. Um balão final com pergunta: "Conseguiu fazer o Pix?"`,
    `Depois de enviar, chame a ferramenta de agendar retorno para a data que ela disse, com a promessa "Enviar o pagamento do restante de ${r}". Se ela não disse o dia exato, pergunte o dia ANTES de enviar o link.`,
    `NÃO chame a equipe humana por causa disto.`,
  ].join("\n");
}

/**
 * O bloco do turno em que a pessoa disse quanto tem hoje e ainda não falou de data (`entradaAPropor`):
 * a agente propõe entrada + restante ANTES de qualquer desconto. O valor da venda não muda.
 */
export function blocoDaPropostaDeEntrada(entrada: { entradaCents: number; restanteCents: number } | null): string {
  if (entrada === null) return "";
  const e = reais(entrada.entradaCents);
  const r = reais(entrada.restanteCents);
  return [
    "",
    "",
    `PROPONHA ENTRADA + RESTANTE (ESTE BLOCO VENCE O DESCONTO DO BLOCO DE PREÇO NESTE TURNO)`,
    `A pessoa disse quanto tem hoje. NÃO ofereça desconto agora. Proponha, em 2 balões:`,
    `1. "Dá pra fazer assim, [nome]: você entra com ${e} hoje e o restante de ${r} fica para um dia que for bom pra você."`,
    `2. "Que dia fica bom pra você mandar o restante?"`,
    `NÃO envie link nem código neste turno: o pagamento da entrada vai quando ela disser o dia.`,
    `Se ela responder que não consegue pagar o restante em dia nenhum, aí sim siga a negociação de valor do bloco de preço.`,
    `Se ela disser que não tem Pix ou saldo e quer pagar no cartão, diga que a entrada também pode ser no cartão e cobre de novo: como ela pediu cartão, o sistema manda só o link, já no valor de ${e}.`,
  ].join("\n");
}

/**
 * O bloco do turno em que a pessoa OFERECEU PAGAR AGORA um valor que cabe num degrau (`valorOferecidoParaPagarAgora`),
 * depois de a entrada + restante já ter sido proposta. A venda fecha nesse degrau, neste turno.
 */
export function blocoDoValorAceito(pricing: Pick<PricingConfig, "steps"> | null | undefined, aceitoCents: number | null): string {
  if (!pricing || aceitoCents === null) return "";
  const degrau = pricing.steps.find((s) => s.price_cents === aceitoCents);
  const links = (degrau?.product_links ?? []).map((l) => `  - ${l.name}: ${l.url}`);
  if (links.length === 0 && degrau?.payment_url) links.push(`  - ${degrau.payment_url}`);
  if (links.length === 0) return "";
  const v = reais(aceitoCents);
  return [
    "",
    "",
    `VALOR ACEITO (ESTE BLOCO VENCE O BLOCO DE PREÇO NESTE TURNO)`,
    `A pessoa ofereceu pagar AGORA. Isso é venda: feche em ${v}. NÃO defenda o valor cheio, NÃO ofereça outro valor e NÃO peça para ela esperar.`,
    `Faça, nesta ordem, numa resposta só:`,
    `1. Um balão: "Fechado, [nome]: fica ${v}, uma vez só, e eu começo o seu trabalho hoje."`,
    `2. O link de ${v} do trabalho dela, SOZINHO em um balão (o sistema acrescenta o Pix desse valor):`,
    ...links,
    `3. Um balão final com pergunta: "Conseguiu fazer o Pix?"`,
    `NÃO chame a equipe humana por causa disto.`,
  ].join("\n");
}

/**
 * O turno em que ela diz, pela primeira vez, um valor abaixo do menor valor (`valorAbaixoDoPisoAgora`): a agente
 * segura o menor valor uma vez e ajuda a pessoa a chegar nele, sem encerrar a conversa.
 */
export function blocoDoValorAbaixoDoPiso(v: { ditoCents: number; pisoCents: number } | null): string {
  if (v === null) return "";
  const dito = reais(v.ditoCents);
  const piso = reais(v.pisoCents);
  return [
    "",
    "",
    `VALOR ABAIXO DO MENOR VALOR (ESTE BLOCO VENCE O BLOCO DE PREÇO NESTE TURNO)`,
    `Ela disse que tem ${dito}. O menor valor deste produto é ${piso}. NESTE turno, uma vez só: diga com carinho que o menor valor é ${piso} e pergunte se ela consegue completar até ${piso} ainda hoje. NÃO aceite ${dito} agora, NÃO fale em entrada ainda, NÃO ofereça outro desconto.`,
    `NÃO se despeça e NÃO encerre: termine com a pergunta. Se ela responder que conseguiu ${piso}, feche em ${piso} e mande o pagamento na hora. Se ela responder que não consegue, o sistema libera o valor dela como entrada no próximo turno.`,
  ].join("\n");
}

/** O nome da marca que o agente escreve para pedir o Pix da entrada: `[[PIX: Entrada]]`. */
export const MARCA_DA_ENTRADA = "Entrada";

/**
 * A TRAVA DO TURNO DA ENTRADA: pergunta antes do Pix é recusada. Medido em 04/11/2026: França escreveu "Só tenho 50$
 * aqui no Pix", a entrada de R$ 50 estava no turno e a agente perguntou "Quanto você consegue hoje?"; o Pix saiu pela
 * mão da equipe. Ademir pediu "faz em 2x?" e ouviu "me diz o dia do restante, que eu te mando o Pix" — nunca recebeu.
 * Só na entrada nova (a combinada antes responde primeiro o que ela perguntou). `enviados` = balões já mandados no turno.
 */
export function perguntaAntesDoPixDaEntrada(
  corpo: string,
  entrada: { entradaCents: number; restanteCents: number; combinadaAntes?: true } | null,
  enviados: readonly string[],
): string | null {
  if (entrada === null || entrada.combinadaAntes) return null;
  if ([...enviados, corpo].some((b) => /pagar no pix/i.test(b))) return null;
  if (!corpo.includes("?")) return null;
  const e = reais(entrada.entradaCents);
  const r = reais(entrada.restanteCents);
  return (
    `Envio recusado: a entrada de ${e} já está fechada neste turno e o Pix tem de sair ANTES de qualquer pergunta. ` +
    `Não pergunte quanto ela consegue, o dia do restante nem se pode mandar. Mande "Fechado, [nome]: você entra com ${e} agora e o restante de ${r} a gente acerta depois." ` +
    `e, sozinha no balão seguinte, a marca [[PIX: ${MARCA_DA_ENTRADA}]]. A pergunta vai depois do Pix.`
  );
}

/**
 * O bloco do turno em que a pessoa disse quanto consegue pagar AGORA (`entradaImediata`): a entrada é esse valor,
 * o Pix sai neste turno e o restante fica para depois. A data do restante é perguntada DEPOIS do Pix, nunca antes.
 */
export function blocoDaEntradaImediata(entrada: { entradaCents: number; restanteCents: number; combinadaAntes?: true } | null): string {
  if (entrada === null) return "";
  const e = reais(entrada.entradaCents);
  const r = reais(entrada.restanteCents);
  if (entrada.combinadaAntes) {
    return [
      "",
      "",
      `ENTRADA JÁ COMBINADA (ESTE BLOCO VENCE O BLOCO DE PREÇO NESTE TURNO)`,
      `Vocês já combinaram: ela entra com ${e} e o restante de ${r} fica para depois. NÃO mude esse valor, NÃO invente outro, NÃO ofereça desconto nem o valor cheio.`,
      `- Responda primeiro o que ela perguntou agora, em poucas palavras.`,
      `- Se ela pedir a chave, disser que vai pagar, que não achou ou que não chegou: mande de novo, escrevendo sozinha num balão a marca [[PIX: ${MARCA_DA_ENTRADA}]] (o sistema troca pela chave e pelo passo a passo de ${e}).`,
      `- NUNCA diga que a chave está "aqui embaixo", "aí em cima" ou "é esta aqui" sem escrever a marca neste envio. Se ela pedir cartão ou link, ou disser que não tem Pix ou saldo, mande a marca de novo: junto com a chave vai um link de cartão já no valor de ${e}. NUNCA diga que o cartão só serve para o valor cheio.`,
      `NÃO chame a equipe humana por causa disto.`,
    ].join("\n");
  }
  return [
    "",
    "",
    `ENTRADA AGORA, NO VALOR QUE ELA DISSE (ESTE BLOCO VENCE O BLOCO DE PREÇO E O RETORNO COMBINADO NESTE TURNO)`,
    `Ela disse quanto consegue pagar agora: ${e}. ACEITE exatamente esse valor como entrada. O restante, ${r}, ela acerta depois. NÃO arredonde, NÃO ofereça outro valor, NÃO defenda o valor cheio, NÃO ofereça desconto e NÃO pergunte a data antes de mandar o Pix.`,
    `Faça, nesta ordem, numa resposta só:`,
    `1. Um balão: "Fechado, [nome]: você entra com ${e} agora e o restante de ${r} a gente acerta depois."`,
    `2. Sozinha no balão seguinte, a marca: [[PIX: ${MARCA_DA_ENTRADA}]] (o sistema troca a marca pelo código do Pix de ${e}).`,
    `3. Um balão final: "Conseguiu fazer o Pix? E me diz que dia fica bom pra acertar o restante."`,
    `Quando ela disser o dia do restante, chame a ferramenta de agendar retorno para essa data, com a promessa "Enviar o pagamento do restante de ${r}".`,
    `NÃO ofereça pergunta nova, simpatia nem outro produto neste turno: ela está fechando o trabalho, e outra oferta agora confunde o que ela está pagando.`,
    `NÃO chame a equipe humana por causa disto.`,
  ].join("\n");
}
