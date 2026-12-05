/**
 * O BLOCO DE PREÇO — o que a agente lê sobre valor e negociação, montado da configuração
 * E do ponto em que a conversa está.
 *
 * Vai no FIM do prompt do turno (o prefixo estável fica intacto para o cache). Assim trocar o
 * valor na tela vale no PRÓXIMO turno, sem publicar versão do prompt e sem número escrito em
 * dois lugares. "Vale mais que qualquer valor escrito antes" existe porque o prompt de um
 * agente antigo ainda pode trazer um preço fixo.
 *
 * ─── Um molde só, escolhido pelo código ─────────────────────────────────────────────
 * Medido no painel de Teste: dada a escada inteira, o modelo pequeno errava o passo. Então o código conta as
 * reclamações (`estado-da-negociacao.ts`) e o bloco traz SÓ o molde do passo atual — os
 * degraus seguintes nem aparecem, e por isso também não vazam para a pessoa.
 *
 * O bloco ensina, mas quem GARANTE o piso é a trava de promessas
 * (`promise_table.minPriceCents`, ligada por `sincronizar-piso.ts`): se o modelo citar um
 * valor abaixo do mínimo, a mensagem é vetada antes de sair.
 */
import { moldeComDesejo } from "./molde-com-desejo";
import { LINHA_DA_PERGUNTA_DO_PIX } from "./pergunta-do-pix";
import { combinadoEmVigor, degrauDoTurno, precoPermitidoAgora } from "./estado-da-negociacao";
import type { EstadoDoPosVenda } from "./pos-venda";
import { pisoEmCentavos, reais, type PricingConfig } from "./tipos";

/** Como a pessoa paga aquele valor, numa frase que a agente pode dizer. */
function comoPagar(d: {
  coupon_code?: string | undefined;
  payment_url?: string | undefined;
  product_links?: readonly { name: string; url: string }[] | undefined;
}): string {
  // Um link por produto: o molde leva um marcador e a lista vem numa linha à parte, para a agente
  // mandar SÓ o link do produto que indicou (uma lista dentro do molde vazaria os outros).
  if ((d.product_links?.length ?? 0) > 0 && !d.coupon_code && !d.payment_url) {
    return "pague por este link: [o link do trabalho que você indicou, da lista de LINKS NESTE VALOR abaixo]";
  }
  if (d.coupon_code && d.payment_url) {
    return `use o cupom ${d.coupon_code} no pagamento, ou pague por este link: ${d.payment_url}`;
  }
  if (d.coupon_code) return `use o cupom ${d.coupon_code} no pagamento, no mesmo link`;
  return `pague por este link: ${d.payment_url ?? ""}`;
}

export interface EstadoDoBloco {
  /** Quantas vezes a pessoa reclamou do valor depois do preço dito. `null` = preço ainda não dito. */
  reclamacoes: number | null;
  /**
   * A pessoa caiu no braço do PASSO MENOR do teste (`teste_passo_menor`): nenhum degrau de desconto é dito. Onde a
   * escada baixaria o trabalho, ela ouve UMA cobrança à parte do assunto dela, e o trabalho fica no valor de venda.
   */
  passoMenor?: boolean;
  /** A pessoa já comprou e a segunda oferta está liberada (`pos-venda.ts`). Ausente/`null` = primeira venda. */
  posVenda?: EstadoDoPosVenda | null;
  /**
   * O valor que esta pessoa combinou pagar em outra data, guardado com o retorno agendado
   * (`lib/followup/retorno-pg.ts`). Ausente/`null` = não há combinado.
   */
  combinadoCents?: number | null;
  /**
   * Quanto a pessoa disse que tem ou consegue pagar (`valorQueAPessoaTem`), quando é menos que o
   * valor de venda. NÃO pula degrau: só muda o texto da oferta. Ausente/`null` = ela não disse.
   */
  valorQueTemCents?: number | null;
  /**
   * A pessoa reclamou do valor nas mensagens que este turno responde (`reclamouDoValorAgora`).
   * `false` = a contagem da conversa está em pé, mas agora ela fala de outra coisa: o turno NÃO
   * oferece desconto. Ausente = `true` (quem monta o estado à mão testa a escada).
   */
  reclamouAgora?: boolean;
  /** A agente já perguntou se manda o Pix e ele não saiu (`jaPerguntouDoPix`): o turno cobra em vez de perguntar. */
  jaPerguntouDoPix?: boolean;
  /** A agente já perguntou quanto ela consegue hoje (`entradaJaPerguntada`): outro "não tenho" encerra a cobrança do dia. */
  entradaJaPerguntada?: boolean;
  /** Ela pediu para pagar no cartão (`lib/preco/pediu-cartao.ts`): a cobrança vai como link de cartão, sem chave Pix. */
  pediuCartao?: boolean;
  /**
   * A pessoa acabou de dar uma data para pagar (`deuDataParaPagar`) e a agente JÁ ofereceu este
   * degrau: o turno fecha o combinado — data + este valor + retorno agendado — em vez de descer
   * mais um degrau ou de mandar a pessoa "chamar quando receber". Ausente/`null` = não é o caso.
   */
  dataParaOValorCents?: number | null;
  /**
   * A pessoa disse que falta para o essencial (`faltaParaOEssencial`): o bloco não traz valor para
   * oferecer nem molde de cobrança — só a instrução de recuar.
   */
  faltaParaOEssencial?: boolean;
  /**
   * A cobrança avulsa da vez (`ofertaPequenaDeHoje`), ainda não oferecida nesta conversa: no turno de fechar a
   * data, ela entra UMA vez como o que cabe hoje. Ausente/`null` = o molde da data sai sem oferta.
   */
  ofertaDeHoje?: { nome: string; precoCents: number } | null;
}

const RECUO_PELO_ESSENCIAL =
  "- ELA DISSE QUE FALTA PARA O ESSENCIAL (remédio, comida, aluguel, conta de casa). NÃO diga preço, NÃO ofereça valor menor, NÃO pergunte como ela prefere pagar, NÃO mande link e NÃO combine data de pagamento. Acolha o que ela disse, diga que a saúde e a casa dela vêm primeiro e que a porta fica aberta quando ela puder. Se ELA pedir o valor de novo, diga só o valor de venda, uma vez, sem insistir.";

/**
 * O turno de FECHAR O COMBINADO: ela deu a data, o valor já foi oferecido. Quem tem nada hoje não
 * ganha mais um degrau por adiar — o valor é o que já foi dito, e é ele que o retorno guarda
 * (`valorCombinadoNaConversa`). O defeito que isto corta é a despedida sem compromisso.
 */
function instrucaoDeFecharADataCombinada(valorCents: number, ofertaDeHoje: EstadoDoBloco["ofertaDeHoje"] = null): string {
  const valor = reais(valorCents);
  // Decisão do dono, 31/10/2026: quem dá a data sai com o combinado E com uma oferta pequena para hoje. Medido no
  // mesmo dia: 6 pessoas disseram "só dia 7", "dia 28", "sexta", e nenhuma ouviu oferta — o retorno da data paga
  // semanas depois, quando paga.
  // Medido em 24/11/2026: desde 21/11 nenhum combinado de data saiu com a oferta; no lugar dela vinham o gesto de hoje
  // do roteiro (presente de graça) e o depoimento. O que cabe hoje é a oferta; o gesto fica para quem disser não.
  const hoje = ofertaDeHoje
    ? ` Na MESMA resposta, num balão separado depois do combinado, ofereça UMA vez o que cabe hoje, com desejo antes do preço: UMA frase ligando o que ela quer saber agora (com as palavras dela) ao que a *${ofertaDeHoje.nome}* responde, e então "Pra hoje, enquanto o dia não chega, eu faço a *${ofertaDeHoje.nome}* por ${reais(ofertaDeHoje.precoCents)}. Quer?" Este balão vem NO LUGAR do gesto de hoje, de simpatia de graça e de depoimento: neste turno, nenhum deles. Se ela disser que sim, cobre como está em COBRANÇAS À PARTE. Se disser não ou não responder a isso, NÃO ofereça de novo: o combinado da data continua de pé, e o gesto de hoje pode vir depois.`
    : "";
  return [
    `- NEGOCIAÇÃO: ela disse que só consegue pagar em outra data, e o valor dela é ${valor}. NÃO ofereça outro valor e NÃO diga "me chama quando receber" nem "quando o dinheiro entrar": quem volta é VOCÊ, na data. Faça as DUAS coisas neste turno:`,
    "  1) chame a ferramenta de agendar retorno (schedule_followup) com a data que ela disse;",
    `  2) responda com ESTE molde e nenhum outro: "Combinado, então: no dia [a data que ela disse] eu te chamo aqui com o link, e o seu valor fica em ${valor}. Se conseguir antes, é só me avisar."${hoje}`,
    `- Se ela não disse um dia que dê para marcar ("quando eu receber", sem dia), NÃO agende ainda: pergunte só "Qual dia cai o seu pagamento? Eu já deixo combinado por ${valor}."`,
    ofertaDeHoje
      ? "- Pergunte o dia UMA vez só."
      : "- Pergunte o dia UMA vez só. Depois de combinar, se o bloco COBRANÇAS À PARTE aparecer, ofereça a cobrança à parte do assunto dela como o que cabe hoje; depois de um não, não insista nela: a próxima oferta é outra.",
    "- Se ela disser que falta para o essencial (comida, remédio, aluguel, conta atrasada), NÃO insista em valor nenhum nem use o molde: acolha, e diga que a porta fica aberta quando ela puder.",
  ].join("\n");
}

/**
 * A instrução de quem JÁ COMBINOU um valor e ficou de pagar depois. Substitui a escada: semanas
 * depois a contagem de reclamações voltou a zero (elas saíram da janela de histórico), e sem isto a
 * agente voltaria ao valor de venda — e o valor combinado seria vetado pela trava de promessas.
 */
/** A entrada pequena de quem pede para começar antes da data: a entrada mínima configurada (ou o menor degrau), até a metade do combinado. Pura. */
export function entradaPequena(c: Pick<PricingConfig, "steps" | "min_down_payment_cents">, combinadoCents: number): number {
  const menorDegrau = c.steps.length > 0 ? Math.min(...c.steps.map((s) => s.price_cents)) : combinadoCents;
  const base = c.min_down_payment_cents ?? menorDegrau;
  return Math.max(100, Math.min(base, Math.floor(combinadoCents / 200) * 100));
}

// Decisão do dono, 02/12/2026: o trabalho não precisa estar pago para vender outro produto. O silêncio do combinado é
// para a iniciativa da agente; o que ELA pede se vende na hora. Medido: Angela combinou R$ 130 para sexta, perguntou
// "fica quanto as 2 [perguntas]?" e ouviu "isso eu só faço depois que o seu trabalho estiver firmado".
function instrucaoDoCombinado(c: PricingConfig, combinadoCents: number): string {
  const valor = reais(combinadoCents);
  const degrau = c.steps.find((s) => s.price_cents === combinadoCents);
  const como = degrau ? comoPagar(degrau) : "mande o link de pagamento desse valor";
  const lista =
    degrau?.product_links && degrau.product_links.length > 0
      ? `\n- LINKS NESTE VALOR (${valor}) — mande SÓ o do trabalho que você indicou, nunca a lista: ${degrau.product_links
          .map((l) => `${l.name}: ${l.url}`)
          .join(" | ")}`
      : "";
  return `- VALOR COMBINADO: esta pessoa já combinou com você ${valor} e ficou de pagar em outra data. O valor DELA é ${valor}: NÃO volte ao valor de venda, NÃO ofereça menos e NÃO renegocie. Quando ela for pagar, diga só "${valor}, como combinamos" e, pra pagar, ${como}. O molde de dizer o preço pela primeira vez NÃO se aplica a ela.${lista}\n- Até a data, por iniciativa sua, NÃO ofereça outro produto, pergunta nem trabalho: só cuide dela. Mas se ELA pedir uma pergunta, uma leitura, uma simpatia ou o valor de qualquer outro produto, venda NESTE turno, pelo bloco COBRANÇAS À PARTE: o combinado não trava o que ela pede, e nunca diga que isso só vem depois do trabalho pago ou firmado. Se ELA pedir para começar antes da data ("pode fazer hoje?"), diga que sim, com uma entrada pequena hoje: "Começo hoje, sim. Você me manda uma entrada de ${reais(entradaPequena(c, combinadoCents))} agora e o restante fica para o dia combinado." Nunca recuse e nunca diga que o trabalho só começa depois do pagamento todo.`;
}

/**
 * O bloco de quem JÁ COMPROU. Substitui o da primeira venda inteiro: a escada de negociação é
 * da compra que já aconteceu, e deixá-la no prompt faria a agente renegociar o que foi pago.
 *
 * O molde é contido de propósito. A pessoa acabou de pagar: a oferta entra UMA vez, ligada ao
 * que ela mesma contou, sem prazo e sem ameaça. "Sem isso o primeiro trabalho não funciona" é
 * dizer que o produto vendido ontem veio incompleto — e é pressão sobre quem já confiou.
 */
function blocoDoPosVenda(p: EstadoDoPosVenda): string {
  const valor = reais(p.priceCents);
  const lista = p.links.map((l) => `${l.name}: ${l.url}`).join(" | ");
  const linhas = [
    "",
    "",
    "PREÇO E PÓS-VENDA (definido pelo operador; vale mais que qualquer valor escrito antes neste prompt)",
    "- Esta pessoa JÁ COMPROU e já pagou. NÃO cobre de novo o que ela comprou e NÃO renegocie aquele valor.",
  ];
  if (p.jaOferecida) {
    linhas.push(
      `- Você JÁ ofereceu um segundo trabalho por ${valor} nesta conversa. NÃO ofereça de novo e não insista. Se ELA pedir o link ou disser que quer, mande só o link do trabalho que ela escolheu.`,
    );
  } else {
    linhas.push(
      `- SEGUNDA OFERTA (uma vez só): primeiro responda o que ela disse e acompanhe o trabalho que ela está fazendo. Se a conversa estiver boa, você PODE oferecer UM segundo trabalho por ${valor}, escolhendo pelo que ELA contou. Use ESTE molde, ${moldeComDesejo("[nome do trabalho]", valor)}`,
    );
    linhas.push(
      "- Sem prazo, sem \"só hoje\", sem vaga, e NUNCA diga que o trabalho que ela comprou não funciona, ou que algo ruim acontece, sem o segundo. Se ela disser não, agradeça e siga o acompanhamento.",
    );
  }
  linhas.push(`- LINKS DO SEGUNDO TRABALHO (${valor}) — mande SÓ o que ela escolher, nunca a lista: ${lista}`);
  linhas.push(`- NUNCA cite valor abaixo de ${valor} e nunca invente cupom, prazo, vaga ou promoção que não esteja escrito aqui.`);
  return linhas.join("\n");
}

/** A instrução de negociação PARA ESTE TURNO — uma só. */
/**
 * As opções da pergunta da entrada. Medido em 20/11/2026: dos 58 leads novos, os que ouviram "Quanto você consegue hoje?"
 * sumiram sem dizer número; em 19/11 as três entradas pagas (R$ 38, 40 e 47) vieram de quem respondeu com um. Opção pronta
 * é mais fácil de responder que pergunta aberta. Só os números, sem "R$": não é oferta de preço (as travas de preço leem R$).
 */
export function opcoesDeEntrada(c: PricingConfig): string {
  const minimo = c.min_down_payment_cents ?? 0;
  const dezena = (cents: number) => Math.max(1000, Math.round(cents / 1000) * 1000);
  const opcoes = [...new Set([Math.max(minimo, dezena(c.list_price_cents * 0.25)), dezena(c.list_price_cents * 0.4), dezena(c.list_price_cents * 0.6)])]
    .filter((v) => v >= minimo && v < c.list_price_cents)
    .sort((x, y) => x - y)
    .map((v) => String(v / 100));
  return opcoes.length > 1 ? `${opcoes.slice(0, -1).join(", ")} ou ${opcoes.at(-1)}` : (opcoes[0] ?? "");
}

/** Quem QUER e não tem nada hoje sai com um passo pequeno, nunca com a porta fechada (Lari, 20/11/2026: "Quero demais"). */
const QUER_MAS_NAO_TEM =
  "- QUER MAS NÃO TEM NADA HOJE: se ela disser que quer (\"quero demais\", \"queria muito\") mas não tem nem a entrada, NÃO encerre com \"fica pra outro dia\": ofereça UMA cobrança à parte do assunto dela (a de A OFERTA DE HOJE, ou a da PORTA ABERTA, quando o bloco trouxer), pelo nome e pelo valor da lista, como um passo pequeno hoje, e diga que o trabalho fica de pé para quando ela puder.";

/**
 * O braço do PASSO MENOR: o trabalho nunca baixa. Na 1ª rodada em que a escada daria um degrau, ela ouve UMA cobrança à
 * parte do assunto dela; depois disso, a porta fica aberta no valor de venda. Pura.
 */
function instrucaoDoPassoMenor(c: PricingConfig, rodada: number, reclamouAgora: boolean): string {
  const venda = reais(c.list_price_cents);
  if (!reclamouAgora) {
    return `- NEGOCIAÇÃO: ela reclamou do valor antes, mas AGORA fala de outra coisa. NÃO ofereça desconto, NÃO fale de valor menor do trabalho e NÃO volte ao assunto do preço por conta própria: responda o que ela disse. O trabalho é ${venda}; se você já ofereceu uma cobrança à parte e ELA quiser pagar, cobre essa pelo valor da lista.`;
  }
  if (rodada === 0) {
    return [
      `- NEGOCIAÇÃO: ela disse de novo que o valor não cabe. NÃO baixe o trabalho e NÃO cite nenhum valor menor para ele: o trabalho fica em ${venda}, guardado para quando ela puder. Ofereça AGORA UM passo menor: UMA cobrança à parte da sua lista, a que é do assunto dela, pelo nome e pelo valor da lista — uma só. Molde, em UM balão: "Não quero que o valor te impeça de começar, [nome]. O seu trabalho fica guardado em ${venda} pra quando você puder. Hoje dá pra começar com [nome da cobrança], [valor da lista]. Quer que eu faça?" Se ela quiser, cobre essa cobrança do jeito de sempre.`,
      "- Se ela disser que falta para o essencial (comida, remédio, aluguel, conta atrasada), NÃO insista em valor nenhum nem use o molde: acolha, e diga que a porta fica aberta quando ela puder.",
    ].join("\n");
  }
  return [
    `- NEGOCIAÇÃO: você já ofereceu um passo menor e ela disse de novo que não cabe. Nesta resposta NÃO cite valor nenhum, NÃO ofereça desconto nem outra cobrança. Responda com ESTE molde e nenhum outro, em UM balão só: "Eu entendo, [nome], e não vou insistir hoje. O seu trabalho fica guardado em ${venda}. Me diz o dia em que o dinheiro entra, que eu te chamo nesse dia." Se ela disser uma data, combine a data com ${venda}.`,
    "- Se ela disser que falta para o essencial (comida, remédio, aluguel, conta atrasada), NÃO pergunte data nem valor: acolha, e diga que a porta fica aberta quando ela puder.",
  ].join("\n");
}

function instrucaoDeNegociacao(
  c: PricingConfig,
  reclamacoes: number | null,
  valorQueTemCents: number | null,
  reclamouAgora: boolean,
  entradaJaPerguntada = false,
  passoMenor = false,
): string {
  const venda = reais(c.list_price_cents);
  const piso = pisoEmCentavos(c);
  // O braço do passo menor troca SÓ as rodadas em que a escada baixaria o trabalho; a defesa e a entrada continuam.
  if (passoMenor && reclamacoes !== null && reclamacoes > 0) {
    const i = degrauDoTurno(c, reclamacoes, valorQueTemCents);
    const entradaRecusada = c.min_down_payment_cents !== undefined && entradaJaPerguntada && reclamacoes >= 2 && valorQueTemCents === null;
    if (c.steps[i] !== undefined || reclamacoes > c.steps.length + 1) return instrucaoDoPassoMenor(c, i, reclamouAgora);
    if (entradaRecusada) return instrucaoDoPassoMenor(c, 0, reclamouAgora);
  }

  if (reclamacoes === null) {
    return "- NEGOCIAÇÃO: você ainda não disse o preço. NÃO fale de desconto nem de valor menor.";
  }
  if (reclamacoes === 0) {
    return "- NEGOCIAÇÃO: ela ainda não reclamou do valor. NÃO ofereça desconto, NÃO fale de valor menor e NÃO insinue que existe. Se ela reclamar, esta instrução muda no próximo turno.";
  }
  // ELA NÃO ESTÁ RECLAMANDO AGORA: a oferta é do turno em que ela reclama. Aqui o valor em vigor
  // fica dito (para quando ela for pagar), e nada é oferecido.
  if (!reclamouAgora) {
    const jaLiberado = c.steps[degrauDoTurno(c, reclamacoes, valorQueTemCents)];
    if (jaLiberado === undefined) {
      return `- NEGOCIAÇÃO: ela reclamou do valor antes, mas AGORA fala de outra coisa. NÃO ofereça desconto, NÃO fale de valor menor e NÃO volte ao assunto do preço por conta própria: responda o que ela disse. O valor é ${venda}. Se ela disser de novo que não cabe, esta instrução muda no próximo turno.`;
    }
    const valorEmVigor = reais(jaLiberado.price_cents);
    const linksEmVigor =
      jaLiberado.product_links && jaLiberado.product_links.length > 0
        ? `\n- LINKS NESTE VALOR (${valorEmVigor}) — mande SÓ o do trabalho que você indicou, nunca a lista: ${jaLiberado.product_links
            .map((l) => `${l.name}: ${l.url}`)
            .join(" | ")}`
        : "";
    return `- NEGOCIAÇÃO: você já ofereceu ${valorEmVigor} a ela, e AGORA ela fala de outra coisa. NÃO ofereça outro valor, NÃO baixe mais e NÃO repita a oferta por conta própria: responda o que ela disse. O valor dela é ${valorEmVigor}; se ELA quiser pagar ou pedir o link, ${comoPagar(jaLiberado)}.${linksEmVigor}`;
  }
  // Ela já ouviu as opções de entrada e respondeu com outro "não tenho", sem número: recusou até a menor. Nenhum degrau
  // acima dela é oferecido hoje (`entradaJaPerguntada`); a régua do dia seguinte pergunta de novo quanto cabe.
  if (c.min_down_payment_cents !== undefined && entradaJaPerguntada && reclamacoes >= 2 && valorQueTemCents === null) {
    return [
      `- NEGOCIAÇÃO: você já perguntou quanto ela consegue hoje e ela disse de novo que não tem. Nesta resposta NÃO cite valor nenhum, NÃO ofereça desconto nem outro preço e NÃO pergunte de novo quanto ela consegue. Responda com ESTE molde e nenhum outro, em UM balão só: "Eu entendo, [nome], e não vou insistir hoje. O seu trabalho fica guardado do jeito que as cartas mostraram. Me diz só o dia em que o dinheiro entra, que eu te chamo nesse dia." Se ela disser um valor ou uma data, esta instrução muda no próximo turno.`,
      QUER_MAS_NAO_TEM,
      "- Se ela disser que falta para o essencial (comida, remédio, aluguel, conta atrasada), NÃO pergunte data nem valor: acolha, e diga que a porta fica aberta quando ela puder.",
    ].join("\n");
  }
  // A 1ª rodada de reclamação é respondida com a DEFESA do valor; da 2ª em diante cada rodada
  // libera UM degrau — dizer quanto tem não pula nenhum (`degrauDoTurno`). Depois de uma rodada a
  // mais que o número de degraus, o mínimo já foi dito.
  if (reclamacoes > c.steps.length + 1) {
    return `- NEGOCIAÇÃO: ela já recebeu o menor valor possível (${reais(piso)}) e ainda diz que não cabe. Responda com ESTE molde e nenhum outro, sem oferecer mais nada e sem perguntar o motivo: "Esse é o menor valor que consigo, ${reais(piso)}. Se hoje não der, me diz o dia em que você consegue e eu deixo combinado por esse valor."
${QUER_MAS_NAO_TEM}`;
  }
  const i = degrauDoTurno(c, reclamacoes, valorQueTemCents);
  const degrau = c.steps[i];
  if (degrau === undefined) {
    // Quem aceita entrada pergunta quanto ela pode hoje antes de qualquer desconto: o valor da venda não muda. Decisão
    // do dono em 01/11/2026: "Valor está alto" ouviu cartão e parcelas, e a conversa acabou sem número nenhum.
    if (c.min_down_payment_cents !== undefined) {
      return [
        `- NEGOCIAÇÃO: ela disse que o valor não cabe. Nesta resposta NÃO baixe, NÃO fale de valor menor e NÃO fale de cartão nem de parcelas: mantenha ${venda} e pergunte quanto ela consegue pagar hoje, dando as opções. Molde, em UM balão só: "Entendo, [nome]. Você não precisa pagar tudo hoje. Quanto você consegue hoje: ${opcoesDeEntrada(c)}? O restante a gente acerta depois." Escreva as opções assim, só os números, sem R$. Termine nessa pergunta. Se ela disser um valor (uma das opções ou outro), o sistema fecha a entrada no próximo turno. Se ela disser de novo que não cabe, esta instrução muda no próximo turno.`,
        QUER_MAS_NAO_TEM,
        "- Se ela disser que falta para o essencial (comida, remédio, aluguel, conta atrasada), NÃO insista em valor nenhum: acolha, e diga que a porta fica aberta quando ela puder.",
      ].join("\n");
    }
    // A DEFESA. Não é repetir o preço: é mostrar que ele cabe do jeito que o roteiro permite pagar.
    // Medido em 08/10/2026: três de quatro pessoas que reclamaram e compraram pagaram o valor
    // cheio depois de ouvir o parcelamento no cartão ou o Pix pelo link.
    return [
      `- NEGOCIAÇÃO: ela disse que o valor não cabe. Nesta resposta NÃO baixe e NÃO fale de valor menor: mantenha ${venda} e mostre como fica fácil pagar, usando as formas de pagamento que o seu roteiro descreve (parcelamento no cartão, Pix pelo link) — a que responder ao que ELA disse. Termine perguntando se assim ela consegue. Se ela disser de novo que não cabe, esta instrução muda no próximo turno.`,
      "- Se ela disser que falta para o essencial (comida, remédio, aluguel, conta atrasada), NÃO insista em valor nenhum: acolha, e diga que a porta fica aberta quando ela puder.",
    ].join("\n");
  }
  const valor = reais(degrau.price_cents);
  const como = comoPagar(degrau);
  const ultimo = i === c.steps.length - 1;
  // O molde NÃO pergunta "quanto você consegue": a resposta não pula degrau, e perguntar para
  // depois oferecer outro número é prometer o que a escada não cumpre.
  const molde = ultimo
    ? `Esse é o menor valor que consigo: ${valor}. Pra pagar, ${como}. Quer seguir?`
    : `Não quero que o valor te impeça. Consigo fazer por ${valor} pra você: ${como}. Cabe pra você hoje?`;
  const lista =
    degrau.product_links && degrau.product_links.length > 0
      ? `\n- LINKS NESTE VALOR (${valor}) — mande SÓ o do trabalho que você indicou, nunca a lista: ${degrau.product_links
          .map((l) => `${l.name}: ${l.url}`)
          .join(" | ")}`
      : "";
  const motivo =
    valorQueTemCents !== null
      ? "ela disse quanto consegue pagar"
      : "ela disse de novo que o valor não cabe";
  return [
    `- NEGOCIAÇÃO: ${motivo}. NÃO repita o valor de venda: ofereça AGORA ${valor}${ultimo ? ", que é o MENOR valor possível" : ""} — este valor e NENHUM outro, mesmo que ela tenha dito um número menor. Responda com ESTE molde e nenhum outro (sem perguntar o motivo, sem chamar outra pessoa): "${molde}"${lista}`,
    // Medido em 08/10/2026: 40 retornos agendados no dia, nenhum com valor combinado — a agente
    // trocava a oferta do degrau por "me chama quando receber", e a pessoa voltava ao valor cheio.
    `- OUTRA DATA: só combine pagamento em outra data DEPOIS de dizer ${valor} e ela responder que hoje não consegue nem esse valor. Ao combinar, diga a data e ${valor} juntos — a data vale para ESTE valor, nunca para o valor de venda.`,
    "- Se ela disser que falta para o essencial (comida, remédio, aluguel, conta atrasada), NÃO insista em valor nenhum nem use o molde: acolha, e diga que a porta fica aberta quando ela puder.",
  ].join("\n");
}

/**
 * Medido em 21/11/2026: ela pediu o link, ouviu que "o link cobra o valor inteiro" e que a entrada era só no Pix, e a
 * conversa acabou em "sem dinheiro". O link de cartão sai em qualquer valor, inclusive o da entrada.
 */
export const LINHA_DO_CARTAO =
  '- ELA QUER PAGAR NO CARTÃO (pediu o link, ou disse que não tem como fazer no Pix). Cobre do jeito de sempre (o link do valor, ou a marca [[PIX: …]]): o código manda SÓ o link de cartão, no valor certo, sem a chave. NÃO mande a chave Pix, NÃO insista no Pix e NÃO diga que o link não aceita metade ou entrada: o link sai no valor que vocês combinarem. "Sem dinheiro na conta" aqui quer dizer que ela paga no cartão, não que desistiu.';

export function blocoDePreco(
  c: PricingConfig | null | undefined,
  estado: EstadoDoBloco = { reclamacoes: null },
): string {
  if (!c || !c.enabled) return "";
  if (estado.posVenda) return blocoDoPosVenda(estado.posVenda);
  const piso = pisoEmCentavos(c);
  const venda = reais(c.list_price_cents);
  const linhas: string[] = [];

  linhas.push("");
  linhas.push("");
  linhas.push("PREÇO E NEGOCIAÇÃO (definido pelo operador; vale mais que qualquer valor escrito antes neste prompt)");
  linhas.push(
    `- Valor de venda: ${venda}. É o que o link de pagamento cobra. Antes de entregar a leitura, se ela pedir preço ou desconto, NÃO fale de valor: "A leitura é por minha conta. O valor do trabalho eu te falo logo depois, quando ler o que é certo."`,
  );
  if (c.anchor_price_cents !== undefined) {
    const ref = reais(c.anchor_price_cents);
    linhas.push(
      `- Valor de referência: ${ref}. Ao dizer o preço pela primeira vez (depois da leitura), use ESTE molde em 2 bolhas: 1ª "O valor de referência do trabalho é ${ref}; pra você fica ${venda}, pagamento único e seguro." 2ª só o link de pagamento do trabalho que você indicou. Cite a referência só nessa vez, sem prazo, sem "só hoje", sem pressão.`,
    );
  } else {
    linhas.push(
      `- Ao dizer o preço pela primeira vez (depois da leitura): se o seu roteiro traz a própria estrutura para apresentar a oferta e o pagamento, siga a do roteiro INTEIRA, com o valor ${venda}. Se não traz, use este molde em 2 bolhas: 1ª "O trabalho custa ${venda}, pagamento único e seguro." 2ª só o link de pagamento do trabalho que você indicou.`,
    );
  }

  if (c.steps.length === 0) {
    linhas.push(
      `- Este valor não tem desconto. Se ela pedir ou disser que está caro, explique com carinho que o valor é único e NÃO invente cupom, promoção ou condição.`,
    );
    if (estado.faltaParaOEssencial === true) linhas.push(RECUO_PELO_ESSENCIAL);
  } else {
    // O combinado só manda enquanto é MENOR que o que a escada libera agora: se a pessoa seguiu
    // reclamando e a escada desceu além dele, vale a escada.
    const combinado = combinadoEmVigor(c, estado.combinadoCents);
    // Fechar a data: só com um degrau JÁ oferecido (e ainda em vigor), sem combinado anterior e sem
    // ela ter dito quanto tem — quem diz um valor ainda está negociando o de hoje.
    // O valor de venda também fecha a data (decisão do dono, 20/10/2026): quem diz "recebo dia 7" ao
    // ouvir o preço cheio não está pedindo desconto.
    const dataPara =
      estado.dataParaOValorCents === c.list_price_cents ? c.list_price_cents : combinadoEmVigor(c, estado.dataParaOValorCents);
    const fechaAData = combinado === null && dataPara !== null && (estado.valorQueTemCents ?? null) === null;
    linhas.push(
      estado.faltaParaOEssencial === true
        ? RECUO_PELO_ESSENCIAL
        : combinado !== null && combinado < precoPermitidoAgora(c, estado.reclamacoes, estado.valorQueTemCents ?? null)
        ? instrucaoDoCombinado(c, combinado)
        : fechaAData
          ? instrucaoDeFecharADataCombinada(dataPara, estado.ofertaDeHoje ?? null)
          : instrucaoDeNegociacao(c, estado.reclamacoes, estado.valorQueTemCents ?? null, estado.reclamouAgora ?? true, estado.entradaJaPerguntada ?? false, estado.passoMenor === true),
    );
    // Medido em produção: o prompt escrito pelo operador mandava chamar a equipe para enviar
    // o link do valor negociado, e a agente obedecia — a negociação morria numa fila de
    // atendimento. Com degraus configurados, o valor e o link de cada um estão AQUI.
    linhas.push(
      "- A negociação de valor é SUA: NÃO chame atendimento humano por causa de valor, desconto, falta de dinheiro ou para enviar link ou Pix. Quem diz o valor e manda o link é você, seguindo a instrução acima.",
    );
  }

  if (estado.jaPerguntouDoPix === true) linhas.push(LINHA_DA_PERGUNTA_DO_PIX);
  if (estado.pediuCartao === true && estado.faltaParaOEssencial !== true) linhas.push(LINHA_DO_CARTAO);
  linhas.push(
    estado.passoMenor === true && c.steps.length > 0
      ? `- O trabalho NUNCA sai por menos de ${venda}: não existe desconto para ele. Valor menor, só o de uma cobrança à parte da sua lista. NUNCA repita o valor que ela propuser: diga só o seu. Nunca invente cupom, prazo, vaga ou promoção que não esteja escrito aqui.`
      : `- NUNCA cite valor abaixo de ${reais(piso)} e NUNCA repita o valor que ela propuser: diga só o seu. Nunca invente cupom, prazo, vaga ou promoção que não esteja escrito aqui.`,
  );
  return linhas.join("\n");
}

/** Nome da skill de plataforma que trata "tá caro" (seed 0069). */
export const SKILL_DE_OBJECAO_DE_PRECO = "objecao-preco";

/**
 * Com a negociação ligada, quem cuida do valor é o bloco de preço — e a skill de plataforma
 * `objecao-preco` manda o oposto do molde dele: perguntar "é o valor em si, ou você esperava
 * algo diferente?" antes de responder. Medido no painel de Teste: com as duas no turno o modelo
 * segue a skill (o que casa por palavra, "caro", chega mais perto da mensagem) e a escada de
 * degraus nunca é oferecida. Sem `pricing` ligado nada muda: a skill segue valendo.
 */
export function semObjecaoDePrecoQuandoHaBloco<T extends { name: string }>(
  skills: readonly T[],
  c: PricingConfig | null | undefined,
): T[] {
  if (!c || !c.enabled) return [...skills];
  return skills.filter((s) => s.name !== SKILL_DE_OBJECAO_DE_PRECO);
}
