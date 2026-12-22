/**
 * EM QUE PASSO DA NEGOCIAÇÃO A CONVERSA ESTÁ — contado pelo código, não deduzido pelo modelo.
 *
 * Medido no painel de Teste: com a escada inteira no prompt ("na 1ª reclamação mantenha, na
 * 2ª ofereça o degrau 1…"), o modelo pequeno errava o passo — repetia a 1ª resposta na 2ª
 * reclamação, ou já oferecia o degrau na 1ª. Contar é trabalho de código: aqui a conversa é
 * lida e o resultado (`reclamacoes`) escolhe UM molde, que é o único que o modelo vê. Os
 * degraus seguintes nem aparecem no prompt, então também não vazam.
 *
 * Conta as mensagens da PESSOA que reclamam do valor (caro, desconto, "faz por menos", "não
 * tenho como pagar"…) DEPOIS de a agente ter dito um preço. Antes disso não há o que
 * negociar: quem pergunta "quanto custa? tem desconto?" antes da leitura ainda não foi
 * apresentada ao valor. `null` = a agente ainda não disse preço nenhum nesta janela de
 * mensagens (ou a janela cortou o trecho): o bloco trata como "não negocie", que é a direção
 * segura.
 *
 * É heurística de palavras, e erra para os dois lados em casos raros ("caro" como vocativo).
 * Errar aqui custa pouco: a escada anda um passo a mais ou a menos, e o piso continua
 * garantido pela trava de promessas.
 */

import { falaPedeCartao } from "./pediu-cartao";
import type { PromiseTable } from "@/lib/agent-engine/guardrails/promise/table";

import { reais, type PricingConfig } from "./tipos";

export interface MensagemParaContar {
  direction: string;
  body: string | null | undefined;
}

export const PRECO_DITO = /R\$\s?\d|\b\d+(?:[.,]\d+)?\s*reais?\b/i;

export const RECLAMACAO_DE_VALOR = new RegExp(
  [
    "(?:t[áa]|est[áa]|ficou|muito|bem|meio|bastante|demais)\\s+car[oa]s?\\b",
    "\\bcar[oa]s?\\s+demais\\b",
    "\\bcar[ií]ssim[oa]\\b",
    "\\bdescont",
    "\\babatiment",
    "\\babaix(?:a|ar|e)\\b",
    "\\bdiminu(?:i|ir)\\b",
    "\\bbarat",
    "\\bpor\\s+menos\\b",
    "\\bmenos\\s+(?:que|de)\\b",
    "\\bfaz\\s+por\\b",
    "\\bfecha\\s+por\\b",
    "\\bd[áa]\\s+pra\\s+fazer\\s+(?:por|mais)\\b",
    // "não tenho O dinheiro", "não tenho ESSE valor", "não tenho tudo isso": medido em
    // produção — sem o artigo no meio a frase mais comum de quem não pode pagar não contava,
    // a escada não andava e a agente, sem valor menor para oferecer, chamava a equipe.
    "n[ãa]o\\s+(?:tenho|consigo|d[áa]|tem\\s+como)\\s+(?:(?:o|esse|este|todo\\s+(?:o|esse)|tudo)\\s+)?(?:dinheiro|valor|grana|isso|como\\s+pagar|condi[çc][õo]es|pagar)",
    "n[ãa]o\\s+tenho\\s+(?:os\\s+|esses\\s+)?(?:R\\$\\s?)?\\d",
    "n[ãa]o\\s+tenho\\s+(?:agora|hoje|no\\s+momento)\\b",
    "\\bdesempregad",
    // Quem só pode pagar depois também não pode pagar o valor de hoje.
    "s[óo]\\s+(?:recebo|consigo\\s+pagar|posso\\s+pagar|vou\\s+ter)\\b",
    "quando\\s+(?:eu\\s+)?receber\\b",
    // "só tenho 60", "tenho só isso", "tô apertada", "vai ficar pra depois": medido em produção em
    // 08/10/2026 — quem tem MENOS que o valor diz assim, e nenhuma dessas contava.
    "\\bs[óo]\\s+tenho\\b",
    "\\btenho\\s+s[óo](?:\\s|$)",
    "\\bapertad",
    "n[ãa]o\\s+(?:vou\\s+)?(?:poder|posso)\\s+(?:pagar|fazer)\\b",
    "(?:vai\\s+)?ficar\\s+pr[ao]\\s+depois\\b",

    "\\bsem\\s+(?:dinheiro|condi[çc][ãa]o|condi[çc][õo]es|grana)\\b",
    // Medido em 01/11/2026: "Valor está alto" e "o valor é muito alto pra mim" não contavam, e a negociação não começava.
    "\\b(?:pre[çc]o|valor)\\s+(?:(?:t[áa]|est[áa]|[ée]|ficou)\\s+)?(?:(?:muito|bem|meio|mt|mto|um\\s+pouco)\\s+)?(?:alto|salgado|puxado|pesado)\\b",
    "\\b(?:t[áa]|est[áa]|ficou)\\s+(?:(?:muito|bem|meio|mt|mto|um\\s+pouco)\\s+)?(?:alto|salgado|puxado)\\b",
    "fora\\s+do\\s+(?:meu\\s+)?or[çc]amento",
    "\\bpromo[çc][ãa]o\\b",
    "\\bcupom\\b",
    // Medido em 31/10/2026: 10 de 11 respostas ao preço de quem não podia pagar não contavam — "tô zerado",
    // "hoje não tem dinheiro", "não posso neste momento", "quando eu tiver condições", "não tenho pois…",
    // "só dia 07", "só mês que vem", "até arrumar um serviço". A escada não andava e a conversa acabava em
    // "fica com Deus" sem valor menor.
    "\\bzerad[oa]\\b",
    "n[ãa]o\\s+tem\\s+(?:dinheiro|grana)\\b",
    "n[ãa]o\\s+(?:posso|consigo|d[áa])\\s+(?:neste|nesse|no)\\s+momento\\b",
    "quando\\s+(?:eu\\s+)?tiver\\s+(?:condi[çc]|dinheiro|grana)",
    "n[ãa]o\\s+tenho\\s+(?:pois|porque|porq|pq|nada|se\\s+eu)\\b",
    "\\bs[óo]\\s+(?:no\\s+)?dia\\s+\\d",
    "\\bs[óo]\\s+(?:o\\s+|n[ao]\\s+)?(?:m[êe]s|semana)\\s+que\\s+vem\\b",
    "\\bs[óo]\\s+(?:no\\s+)?(?:fim|final)\\s+d[oe]\\s+m[êe]s\\b",
    "arrumar\\s+(?:um\\s+)?(?:servi[çc]o|emprego|trabalho)\\b",
    "\\bsem\\s+(?:emprego|servi[çc]o)\\b",
    // Medido em 27/11/2026: "Realmente não é caro, eu é que não tenho disponível hoje" não contava (a palavra no meio
    // quebrava "não tenho hoje"); a negociação não começou e a conversa acabou em despedida, sem a pergunta da entrada.
    "n[ãa]o\\s+tenho\\s+(?:\\S+\\s+){1,2}(?:agora|hoje|no\\s+momento)\\b",
    "n[ãa]o\\s+tenho\\s+(?:o\\s+valor\\s+|dinheiro\\s+)?dispon[ií]vel\\b",
    "n[ãa]o\\s+cab(?:e|a)\\s+(?:no|em)\\s+(?:meu\\s+)?(?:bolso|or[çc]amento)\\b",
  ].join("|"),
  "i",
);

/** Um histórico colado no painel de Teste vira várias mensagens (ver `expandirHistoricoColado`). */
const LINHA_DE_HISTORICO = /^\s*(Lead|Cliente|Pessoa|Esmeralda|Agente|Atendente)\s*:\s*(.*)$/i;

/**
 * O painel de Teste roda UMA mensagem. Quem cola ali um histórico com linhas "Lead: …" e
 * "Esmeralda: …" (ou Cliente/Agente) testa a escada de negociação como se fosse a conversa:
 * cada linha vira uma mensagem. Mensagem sem esse formato passa como veio — na produção
 * nenhuma mensagem real tem esse formato de linha, e o efeito é nulo.
 */
export function expandirHistoricoColado(msgs: readonly MensagemParaContar[]): MensagemParaContar[] {
  const saida: MensagemParaContar[] = [];
  for (const m of msgs) {
    const corpo = m.body ?? "";
    if (!/^\s*(Lead|Cliente|Pessoa|Esmeralda|Agente|Atendente)\s*:/im.test(corpo)) {
      saida.push(m);
      continue;
    }
    let atual: MensagemParaContar | null = null;
    for (const linha of corpo.split("\n")) {
      const achou = LINHA_DE_HISTORICO.exec(linha);
      if (achou) {
        const quem = achou[1]!.toLowerCase();
        const nossa = quem === "esmeralda" || quem === "agente" || quem === "atendente";
        atual = { direction: nossa ? "outbound" : "inbound", body: achou[2] ?? "" };
        saida.push(atual);
      } else if (atual !== null && linha.trim() !== "" && !/^\[/.test(linha.trim())) {
        atual.body = `${atual.body ?? ""}\n${linha}`;
      } else if (linha.trim() !== "" && !/^\[/.test(linha.trim())) {
        // Texto solto depois do histórico ("[Nova mensagem do lead]\ntá caro"): é da pessoa.
        atual = { direction: "inbound", body: linha };
        saida.push(atual);
      } else if (/^\[/.test(linha.trim())) {
        atual = null; // marcador do painel: a próxima linha solta é a mensagem nova
      }
    }
  }
  return saida;
}

/**
 * EM QUE DEGRAU A CONVERSA ESTÁ — o índice em `steps`, ou `-1` para o valor de venda.
 *
 * UM DEGRAU POR VEZ, sempre: a 1ª rodada de reclamação é respondida com a defesa do valor; da 2ª
 * em diante cada rodada libera UM degrau (`reclamacoesDeValor` conta rodadas, não mensagens).
 *
 * ⚠️ A pessoa dizer quanto tem NÃO pula degrau. De 08 a 09/10/2026 pulava: "só tenho 50" levava a
 * agente de R$ 130 direto a R$ 50, o menor valor, na resposta seguinte — medido nas conversas de
 * 09/10, e o dono viu a queda de 130 para 50 na tela. Quem diz um número abre a negociação; a
 * agente responde com o PRÓXIMO degrau, e só desce outro se a pessoa disser de novo que não cabe.
 * O parâmetro fica na assinatura porque o estado do turno o carrega; aqui ele não decide nada.
 *
 * Histórico da regra: até 08/10 a 1ª reclamação só repetia o valor e cada mensagem seguinte
 * liberava um degrau (42 reclamaram, 1 comprou); em 09/10 de manhã a escada descia já na 1ª
 * (14 ofertas, nenhuma compra); à tarde a defesa da 1ª voltou.
 */
export function degrauDoTurno(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  reclamacoes: number | null,
  _valorQueTemCents: number | null = null,
): number {
  if (reclamacoes === null || reclamacoes <= 0 || c.steps.length === 0) return -1;
  return Math.min(reclamacoes - 2, c.steps.length - 1);
}

/**
 * O MENOR valor que a agente pode citar NESTE turno — a escada em números.
 *
 * É o que a trava de promessas do turno usa: se o modelo ignorar o molde e oferecer um valor
 * abaixo do degrau liberado (o defeito que custa dinheiro), a mensagem é vetada antes de sair.
 * O defeito contrário — não oferecer o degrau quando podia — só deixa de conceder, e o bloco de
 * preço cuida dele.
 */
/**
 * O VALOR OFERECIDO POR UM LEMBRETE DE SILÊNCIO VALE NA CONVERSA. A recuperação de silêncio pode oferecer um degrau
 * da escada a quem ouviu o preço e sumiu (`recovery.step_offers_cents`). Quando a pessoa responde "quero", o turno
 * tem de cobrar esse valor — e a escada só desce por reclamação. Por isso a oferta conta como as reclamações que
 * levariam a esse degrau: bloco de preço, link, Pix e trava de promessa passam a enxergar o mesmo valor.
 * Valor que não é degrau não muda nada.
 */
export function reclamacoesComOfertaPorSilencio(
  c: Pick<PricingConfig, "steps">,
  reclamacoes: number | null,
  ofertaCents: number | null,
): number | null {
  if (ofertaCents === null) return reclamacoes;
  const i = c.steps.findIndex((d) => d.price_cents === ofertaCents);
  if (i === -1) return reclamacoes;
  // `degrauDoTurno` devolve `reclamacoes - 2`: o degrau i é alcançado com i + 2 reclamações.
  return Math.max(reclamacoes ?? 0, i + 2);
}

/**
 * O LEMBRETE SÓ OFERECE VALOR MENOR DO QUE A PESSOA JÁ OUVIU. A régua (`recovery.step_offers_cents`) tem valores fixos
 * por passo e não sabia o que a conversa já tinha dito. Medido em 31/10/2026: quem tinha ouvido R$ 60 de manhã recebeu
 * "consegui deixar o seu trabalho por R$ 100" à tarde, em nome de um desconto que era um aumento.
 *
 * Só conta valor da escada: o texto também cita pergunta de R$ 5, referência de R$ 380 e parcela. Pura.
 */
export function ofertaAindaDesce(
  c: Pick<PricingConfig, "steps">,
  ofertaCents: number,
  falasDaAgente: readonly string[],
): boolean {
  const degraus = new Set(c.steps.map((s) => s.price_cents));
  for (const fala of falasDaAgente) {
    for (const achado of fala.matchAll(VALORES_EM_REAIS)) {
      const cents = Number(achado[1]!.replace(/\./g, "")) * 100 + Number(achado[2] ?? "0");
      if (degraus.has(cents) && cents <= ofertaCents) return false;
    }
  }
  return true;
}

/**
 * UM PREÇO POR DIA: a conversa já ouviu um valor da escada desde `desde`. A régua tem dois passos com oferta (3 h e
 * 6 h), e com o envio de 24 h os dois caíam no mesmo dia. Medido em 21/11/2026: em 7 dias, 35 das 44 quedas de preço
 * dentro de um mesmo dia vieram da régua, sem a pessoa pedir nada (R$ 130 → R$ 100 → R$ 60 em poucas horas).
 */
export function degrauDitoDesde(
  c: Pick<PricingConfig, "steps">,
  falas: readonly { body: string; created_at: string | Date }[],
  desde: Date,
): boolean {
  const degraus = new Set(c.steps.map((s) => s.price_cents));
  return falas.some(
    (f) =>
      new Date(f.created_at).getTime() >= desde.getTime() &&
      [...f.body.matchAll(VALORES_EM_REAIS)].some((a) => degraus.has(Number(a[1]!.replace(/\./g, "")) * 100 + Number(a[2] ?? "0"))),
  );
}

/**
 * O passo da régua só vale como oferta se o valor foi escrito na conversa: um passo que saiu sem oferta (quem já ouviu
 * valor menor, quem avisou a pausa) também fica registrado, e sem esta conferência liberaria um valor que ninguém disse.
 */
export function ofertaFoiDita(ofertaCents: number, mensagens: readonly MensagemParaContar[]): boolean {
  return mensagens.some(
    (m) =>
      m.direction === "outbound" &&
      [...(m.body ?? "").matchAll(VALORES_EM_REAIS)].some(
        (a) => Number(a[1]!.replace(/\./g, "")) * 100 + Number(a[2] ?? "0") === ofertaCents,
      ),
  );
}

export function precoPermitidoAgora(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  reclamacoes: number | null,
  valorQueTemCents: number | null = null,
): number {
  const i = degrauDoTurno(c, reclamacoes, valorQueTemCents);
  return i === -1 ? c.list_price_cents : c.steps[i]!.price_cents;
}

/**
 * A tabela de promessas do TURNO: a da organização, com o piso subido para o que a escada
 * permite agora. Nunca desce o piso da organização — só o sobe. Sem tabela da org, cria uma só
 * com o piso do turno.
 */
export function tabelaDoTurno(
  base: PromiseTable | null,
  pisoDoTurno: number | undefined,
  /** Quem paga em moeda estrangeira: o preço fixo dela é o piso dos valores escritos nessa moeda. */
  pisoEmOutraMoeda?: { moeda: string; cents: number },
  /** Os valores exatos das cobranças avulsas que este turno pode dizer (`lib/preco/extras.ts`). */
  precosLiberados?: readonly number[],
): PromiseTable | null {
  const comPisoSemExtras =
    pisoDoTurno === undefined ? base : { ...(base ?? {}), minPriceCents: Math.max(base?.minPriceCents ?? 0, pisoDoTurno) };
  const comPiso =
    precosLiberados !== undefined && precosLiberados.length > 0
      ? { ...(comPisoSemExtras ?? {}), precosLiberadosCents: [...precosLiberados] }
      : comPisoSemExtras;
  // Só o euro é lido como preço pela trava (`promise/engine.ts`); valor em outra moeda passa sem veto.
  if (pisoEmOutraMoeda?.moeda !== "EUR") return comPiso;
  return { ...(comPiso ?? {}), minPriceCentsPorMoeda: { EUR: pisoEmOutraMoeda.cents } };
}

/** A mensagem da pessoa reclama do valor, adia o pagamento ou é a negativa curta de quem não pode. */
function reclamaDoValor(m: MensagemParaContar): boolean {
  // Adiar o pagamento também é dizer que o valor não cabe hoje: "vou ter o dinheiro só semana que
  // vem" não tem nenhuma palavra de reclamação, e em 08/10/2026 passou sem oferta nenhuma.
  // Quem pede o cartão ("não tenho como fazer no Pix, não tenho dinheiro na conta") tem limite, não falta de dinheiro.
  return (
    m.direction === "inbound" &&
    !falaPedeCartao(m.body ?? "") &&
    (RECLAMACAO_DE_VALOR.test(m.body ?? "") || adiaOPagamento(m.body ?? "") || negativaCurta(m.body ?? ""))
  );
}

/**
 * Quantas RODADAS de reclamação do valor a conversa teve. `null` = preço ainda não dito.
 *
 * Uma rodada é o que a pessoa escreve entre duas falas da agente. Três mensagens seguidas ("não
 * consigo", "tô sem dinheiro", "mas obrigada") são UMA rodada: a agente ainda não respondeu, e a
 * escada só anda depois de a pessoa ouvir a resposta e dizer de novo que não cabe.
 *
 * ⚠️ Até 09/10/2026 contava-se MENSAGEM, e somava-se uma pelo aviso dado antes do preço ("já vou
 * dizendo que estou sem dinheiro"). Medido nas conversas daquele dia: quem escreveu a reclamação
 * em duas mensagens seguidas recebeu o primeiro degrau sem ouvir defesa nenhuma, e quem tinha
 * avisado antes pulou do valor de venda para o segundo degrau. O aviso de antes do preço não
 * conta mais: antes do preço não há o que negociar.
 */
export function reclamacoesDeValor(mensagens: readonly MensagemParaContar[]): number | null {
  const msgs = expandirHistoricoColado(mensagens);
  const primeiroPreco = msgs.findIndex((m) => m.direction === "outbound" && PRECO_DITO.test(m.body ?? ""));
  if (primeiroPreco === -1) return null;
  let rodadas = 0;
  let rodadaJaContada = false;
  for (const m of msgs.slice(primeiroPreco + 1)) {
    if (m.direction !== "inbound") {
      rodadaJaContada = false;
      continue;
    }
    if (!rodadaJaContada && reclamaDoValor(m)) {
      rodadas += 1;
      rodadaJaContada = true;
    }
  }
  return rodadas;
}

/**
 * A PESSOA RECLAMOU DO VALOR NAS MENSAGENS QUE ESTE TURNO RESPONDE (as dela depois da última
 * fala da agente) — reclamação, adiamento, negativa curta ou um valor que ela diz ter.
 *
 * A contagem é da conversa inteira; a OFERTA é do turno. Medido em 09/10/2026: a pessoa reclamou,
 * ouviu a defesa, respondeu "ele volta?" — e recebeu "consigo fazer por R$ 100", porque a contagem
 * continuava em pé. Quem voltou a falar do caso não está pedindo desconto.
 */
export function reclamouDoValorAgora(
  c: Pick<PricingConfig, "list_price_cents">,
  mensagens: readonly MensagemParaContar[],
): boolean {
  const msgs = expandirHistoricoColado(mensagens);
  const fim = msgs.length;
  let inicio = fim;
  while (inicio > 0 && msgs[inicio - 1]!.direction === "inbound") inicio -= 1;
  const daVez = msgs.slice(inicio, fim);
  if (daVez.some(reclamaDoValor)) return true;
  // "Só tenho 80" pode não ter palavra de reclamação nenhuma.
  const dito = valorQueAPessoaTem([...msgs.slice(0, inicio), ...daVez]);
  const ditoAntes = valorQueAPessoaTem(msgs.slice(0, inicio));
  return dito !== null && dito < c.list_price_cents && dito !== ditoAntes;
}

/**
 * Um valor dito pela pessoa como o que ELA tem ou consegue pagar: "só tenho 60", "consigo 70",
 * "faz por 80", "R$ 50", "50 reais". O que vem depois do número exclui o que não é dinheiro
 * ("35 anos", "12x"); "dia 10" nem casa, porque falta o verbo.
 */
const VALOR_QUE_TEM = new RegExp(
  [
    // 29/11/2026: "Te pago os trinta" e "Se conseguir fazer uns 12" não eram lidos (artigo/"te" no meio, "conseguir").
    "(?:s[óo]\\s+tenho|tenho\\s+s[óo]|tenho|s[óo]\\s+consigo|consigo|conseguir(?:ia)?|posso|d[áa]\\s+pra|deixa|faz|fecha|pago|dou|mando|arrum(?:o|a|ar)|arranj(?:o|a|ar))" +
      "(?:\\s+(?:pagar|fazer|dar|mandar|por|pra\\s+mim|p\\s+mim|s[óo]|apenas|at[ée]|uns|os|as|te|no\\s+m[áa]ximo|agora|hoje))*\\s+(?:R\\$\\s?)?(\\d{2,3})(?:[.,]\\d{2})?(?!\\d)",
    "R\\$\\s?(\\d{2,3})(?:[.,]\\d{2})?(?!\\d)",
    "(?<!\\d)(\\d{2,3})(?:[.,]\\d{2})?\\s*(?:reais|real|contos?|pilas?)\\b",
    // "Só posso te fazer o Pix de 30" (09/11/2026): sem esta forma, o 30 não era lido.
    "\\bpix\\s+de\\s+(?:R\\$\\s?)?(\\d{2,3})(?:[.,]\\d{2})?(?!\\d)",
  ].join("|"),
  "gi",
);
const NAO_E_DINHEIRO = /^\s*(?:x\b|vezes|anos?\b|dias?\b|meses|m[êe]s\b|horas?\b|h\b|%|kg|km)/i;
const NEGADO = /(?:n[ãa]o|nem|sem)\s+(?:\S+\s+){0,2}$/i;
/** O que ela TINHA ou gastou não é o que tem: "Eu tinha 20 reais e comprei o teste de gravidez" (28/11/2026). */
const NO_PASSADO = /\b(?:tinha|tive|gastei|perdi|custou|custa|devo)\s+(?:\S+\s+){0,2}$/i;
/** "o restante tenho 20,00 reais na conta" (29/11/2026): "tenho" entre o restante e o número é o que ela tem agora. */
const TEM_AGORA = /\btenho\b/i;
/**
 * O valor do RESTANTE não é o que ela tem agora. Medido em 09/11/2026: "Só posso te fazer o Pix de 30. O restante posso te
 * fazer no final do mês" e, no balão seguinte, "Os 100 reais" — o 100 virava a entrada e o 30 o restante.
 */
const RESTANTE_LOGO_ANTES = /(?:restante|resto|o\s+que\s+falta)\D{0,30}$/i;
const RESTANTE_SEM_VALOR_NO_FIM = /(?:restante|resto|o\s+que\s+falta)\D*$/i;
const HOJE_OU_AGORA = /\b(?:hoje|agora)\b/i;

/**
 * O NÚMERO SOZINHO que responde à pergunta de quanto ela tem. Medido em 30/10/2026: a agente perguntou "quanto caberia
 * de verdade pra você?", a cliente respondeu só "80", e nada reconheceu o valor — a agente defendeu os R$ 130 e
 * ofereceu uma pergunta de R$ 5; o dono fechou a entrada de 80 à mão. Só vale logo depois de a agente perguntar o valor.
 */
const SO_O_NUMERO = /^\s*(?:(?:uns|s[óo]|apenas|hoje|agora)\s+)?(?:R\$\s?)?(\d{2,3})(?:[.,]\d{2})?\s*(?:reais)?\s*(?:hoje|agora|s[óo])?\s*[.!]?\s*$/i;
export const PERGUNTOU_QUANTO =
  /\bquanto\s+(?:(?:que\s+)?(?:caberia|cabe|daria|d[áa]|consegue|conseguiria|pode|poderia|tem)|voc[êe]\s+(?:tem|consegue|conseguiria|pode|poderia))\b|\bo\s+que\s+(?:cabe|caberia)\b/i;

const DEZENAS: Record<string, number> = {
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cinqüenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
};
const UNIDADES: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, "três": 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const SOLTOS: Record<string, number> = { dez: 10, onze: 11, doze: 12, quinze: 15, cem: 100, cento: 100 };
const DEZENA_E_UNIDADE = new RegExp(
  `\\b(${Object.keys(DEZENAS).join("|")})(?:\\s+e\\s+(${Object.keys(UNIDADES).join("|")}))?\\b`,
  "gi",
);
const SOLTO = new RegExp(`\\b(${Object.keys(SOLTOS).join("|")})\\b(?!\\s+e\\s)`, "gi");

/**
 * O valor do jeito que a pessoa escreve, em algarismo, antes de ler: "trinta reais" vira "30 reais", "vinte e cinco"
 * vira "25", e "20: 00 reais" / "20 , 00" viram "20,00". Medido em 28/11/2026: "Consigo 20: 00 reais hoje" foi lido
 * como R$ 0 (o "00" antes de "reais" ganhava do 20) e "E trinta Reais" não foi lido; a agente recusou as duas
 * entradas e disse que "não fecha", com o mínimo de R$ 10 configurado.
 */
export function valorEmAlgarismos(texto: string): string {
  return texto
    .replace(DEZENA_E_UNIDADE, (_m, d: string, u?: string) =>
      String((DEZENAS[d.toLowerCase()] ?? 0) + (u ? (UNIDADES[u.toLowerCase()] ?? 0) : 0)),
    )
    .replace(SOLTO, (_m, s: string) => String(SOLTOS[s.toLowerCase()] ?? s))
    .replace(/(?<!\d)(\d{2,3})\s*[:.,]\s*(00|\d0|\d{2})(?!\d)/g, "$1,$2");
}

/**
 * QUANTO A PESSOA DISSE QUE TEM, em centavos — a última vez que ela disse, depois do preço.
 * `null` = não disse (ou disse só o que NÃO tem: "não tenho 100" é reclamação, não proposta).
 *
 * NÃO pula a escada (`degrauDoTurno`): conta como reclamação e muda o texto da oferta. A agente
 * nunca repete o número dela — oferece o próximo degrau.
 */
export function valorQueAPessoaTem(mensagens: readonly MensagemParaContar[]): number | null {
  const msgs = expandirHistoricoColado(mensagens);
  const primeiroPreco = msgs.findIndex((m) => m.direction === "outbound" && PRECO_DITO.test(m.body ?? ""));
  if (primeiroPreco === -1) return null;
  for (let i = msgs.length - 1; i > primeiroPreco; i -= 1) {
    const m = msgs[i]!;
    if (m.direction !== "inbound") continue;
    const corpo = valorEmAlgarismos(m.body ?? "");
    const anterior = msgs[i - 1];
    if (anterior?.direction === "inbound" && RESTANTE_SEM_VALOR_NO_FIM.test(anterior.body ?? "") && !HOJE_OU_AGORA.test(corpo)) continue;
    let achado: number | null = null;
    for (const a of corpo.matchAll(VALOR_QUE_TEM)) {
      const numero = a[1] ?? a[2] ?? a[3] ?? a[4];
      // "00", "05": nenhum valor em reais começa com zero — é o centavo de um valor escrito com espaço ou dois-pontos.
      if (numero === undefined || numero.startsWith("0")) continue;
      const inicio = a.index ?? 0;
      if (NAO_E_DINHEIRO.test(corpo.slice(inicio + a[0].length))) continue;
      if (NEGADO.test(corpo.slice(0, inicio))) continue;
      const antes = corpo.slice(0, inicio);
      if (NO_PASSADO.test(antes)) continue;
      const depoisDoRestante = antes.slice(antes.search(RESTANTE_LOGO_ANTES)) + a[0];
      if (RESTANTE_LOGO_ANTES.test(antes) && !HOJE_OU_AGORA.test(depoisDoRestante) && !TEM_AGORA.test(depoisDoRestante)) continue;
      achado = Number(numero) * 100;
    }
    if (achado === null && SO_O_NUMERO.test(corpo)) {
      // A pergunta pode ter saído em balões separados.
      const falas = msgs.slice(0, i).filter((x) => x.direction === "outbound").slice(-3).map((x) => x.body ?? "").join("\n");
      if (PERGUNTOU_QUANTO.test(falas)) achado = Number(SO_O_NUMERO.exec(corpo)![1]) * 100;
    }
    if (achado !== null) return achado;
  }
  return null;
}

/**
 * A AGENTE JÁ PERGUNTOU QUANTO ELA CONSEGUE, depois de dizer o preço ("O que cabe pra você hoje de entrada?"; até 09/12/2026, "Quanto você consegue hoje: 30, 50 ou 80?").
 * Quem responde a essa pergunta com outro "não tenho" já recusou até a menor entrada: oferecer um degrau acima dela
 * é empurrar valor mais alto (decisão do dono, 01/11/2026). Medido em 21/11/2026: "não tenho como pagar" depois das
 * opções de entrada recebeu "Não vou insistir… Consigo fazer por R$ 100", e o depoimento que sai com o preço.
 */
export function entradaJaPerguntada(mensagens: readonly MensagemParaContar[]): boolean {
  const msgs = expandirHistoricoColado(mensagens);
  const primeiroPreco = msgs.findIndex((m) => m.direction === "outbound" && PRECO_DITO.test(m.body ?? ""));
  if (primeiroPreco === -1) return false;
  return msgs.slice(primeiroPreco).some((m) => m.direction === "outbound" && PERGUNTOU_QUANTO.test(m.body ?? ""));
}

/**
 * O estado que o turno usa: a contagem de rodadas, o valor que a pessoa disse ter e se ela
 * reclamou AGORA. Dizer o valor já é uma reclamação.
 */
export function estadoDaNegociacao(
  c: Pick<PricingConfig, "list_price_cents">,
  mensagens: readonly MensagemParaContar[],
): { reclamacoes: number | null; valorQueTemCents: number | null; reclamouAgora: boolean } {
  const reclamacoes = reclamacoesDeValor(mensagens);
  const dito = valorQueAPessoaTem(mensagens);
  const valorQueTemCents = dito !== null && dito < c.list_price_cents ? dito : null;
  return {
    reclamacoes: reclamacoes !== null && valorQueTemCents !== null ? Math.max(reclamacoes, 1) : reclamacoes,
    valorQueTemCents,
    reclamouAgora: reclamacoes !== null && reclamouDoValorAgora(c, mensagens),
  };
}

const RETORNO_DE_PAGAMENTO = /R\$|\blink\b|\bpag|\breceb|\bpix\b|\bvalor\b|combinad|\brito\b|\bfechar\b|dinheiro/i;

/**
 * O DEGRAU QUE FALTA OFERECER ANTES DE AGENDAR O PAGAMENTO, em centavos — ou `null` quando o
 * agendamento pode seguir.
 *
 * Medido em 08/10/2026, com a escada já descendo na 1ª reclamação: três retornos de pagamento
 * foram agendados em meia hora "para enviar o link de R$ 130", sem a agente ter oferecido o
 * degrau liberado. Quem diz "só recebo dia 20" ouviria na data o valor cheio que já recusou.
 * Aqui o agendamento de PAGAMENTO é recusado até a agente dizer um valor da escada; retorno que
 * não fala de pagamento ("volto amanhã para saber como você passou") segue livre.
 *
 * ⚠️ DATA DITA PELA PESSOA, SEM VALOR MENOR, NÃO PEDE DEGRAU (decisão do dono em 20/10/2026): quem
 * diz "só recebo dia 7" ao ouvir o preço não está pedindo desconto — o combinado é pelo valor de
 * venda. Medido naquele dia: "só lá pelo dia 7 de novembro recebo" recebeu R$ 100 na hora, e o
 * desconto não trouxe o pagamento para antes. A escada segue para quem diz que está caro ou quanto tem.
 */
export function degrauQueFaltaOferecerAntesDeAgendar(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  estado: { reclamacoes: number | null; valorQueTemCents: number | null; combinadoCents: number | null },
  mensagens: readonly MensagemParaContar[],
  textoDoRetorno: string,
): number | null {
  if (!RETORNO_DE_PAGAMENTO.test(textoDoRetorno)) return null;
  if (estado.combinadoCents !== null) return null;
  if (estado.valorQueTemCents === null && deuDataParaPagar(mensagens)) return null;
  const i = degrauDoTurno(c, estado.reclamacoes, estado.valorQueTemCents);
  if (i === -1) return null;
  if (valorCombinadoNaConversa(c, mensagens) !== null) return null;
  return c.steps[i]!.price_cents;
}

/** Uma data dita sem rodeio: "dia 27", "27/10", "fim do mês", "só recebo…", "quando cair". */
const DATA_CERTA =
  /\bdia\s+\d{1,2}\b|\b\d{1,2}\/\d{1,2}\b|(?:fim|final|come[çc]o|in[ií]cio|meio)\s+d[oe]\s+m[êe]s|m[êe]s\s+que\s+vem|pr[óo]ximo\s+m[êe]s|semana\s+que\s+vem|pr[óo]xima\s+semana|quinto\s+dia\s+[úu]til|quando\s+(?:eu\s+)?(?:receber|cair|sair)|s[óo]\s+recebo|dia\s+d[oe]\s+(?:meu\s+)?pagamento/i;
/** "amanhã", "sexta": só é data de pagamento se a mesma mensagem fala de pagar ou receber. */
const DATA_SOLTA = /\bamanh[ãa]\b|\b(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b/i;
const FALA_DE_PAGAR = /receb|pag[oau]|dinheiro|grana|sal[áa]rio|pix|consigo|mando|fa[çc]o\b|fazer\b|cai\b|cair\b|vou\s+ter|tiver\b/i;

/**
 * A resposta curta de quem não pode: "Não consigo", "não dá", "infelizmente não tenho". Sem objeto
 * ela não casa com `RECLAMACAO_DE_VALOR`, e em 08/10/2026 foi a resposta ao preço de quem já tinha
 * dito seis vezes que estava sem dinheiro — a contagem ficou em zero e o valor cheio foi repetido.
 * Só vale quando é a mensagem INTEIRA: com objeto ("não tenho cartão") ela fala de outra coisa.
 */
const NEGATIVA_CURTA =
  /^(?:infelizmente\s+)?n[ãa]o\s+(?:consigo|posso|d[áa]|tenho|tem\s+como|vou\s+conseguir|vai\s+dar)(?:\s+(?:n[ãa]o|agora|hoje|mesmo|infelizmente|nada|ainda))*$/i;
function negativaCurta(corpo: string): boolean {
  // A mensagem INTEIRA é a negativa (pontuação e emoji do fim não contam): "não tenho cartão" e
  // "não tenho dúvida" têm objeto, e o objeto diz que não é sobre o valor.
  return NEGATIVA_CURTA.test(corpo.trim().replace(/[^a-zà-ú]+$/i, ""));
}

/** A mensagem adia o pagamento: uma data (certa ou solta) JUNTO de fala de pagar ou receber. */
function adiaOPagamento(corpo: string): boolean {
  return (DATA_CERTA.test(corpo) || DATA_SOLTA.test(corpo)) && FALA_DE_PAGAR.test(corpo);
}

/**
 * A PESSOA DISSE QUE FALTA PARA O ESSENCIAL — remédio, comida, aluguel, gás, luz, água.
 *
 * Medido em 08/10/2026: uma pessoa escreveu que ia "deixar de comprar remédio pressão" e, minutos
 * depois, recebeu o preço, a pergunta "Pix ou cartão?" e uma data de pagamento. A regra de recuar
 * existia só como frase dentro do molde de negociação; aqui é o código que decide, olhando a
 * conversa inteira, e o bloco de preço deixa de trazer valor para oferecer.
 */
const FALTA_PARA_O_ESSENCIAL =
  /(?:deixa(?:r|ndo|rei)?\s+de\s+(?:comprar|pagar|comer)|sem\s+(?:dinheiro\s+)?(?:pr[ao]s?|para\s+(?:o|a|os|as)?)|n[ãa]o\s+tenho\s+(?:nem\s+)?(?:dinheiro\s+)?(?:pr[ao]s?|para\s+(?:o|a|os|as)?)|nem\s+pr[ao]s?|falta(?:ndo)?|tirar\s+d[oae]s?)\s*(?:\S+\s+){0,3}?(?:rem[ée]dios?|comida|comer|aluguel|g[áa]s|conta\s+de\s+luz|[áa]gua\b|leite|fraldas?|feira|mercado)/i;

export function faltaParaOEssencial(mensagens: readonly MensagemParaContar[]): boolean {
  return expandirHistoricoColado(mensagens).some((m) => m.direction === "inbound" && FALTA_PARA_O_ESSENCIAL.test(m.body ?? ""));
}

/**
 * A PESSOA DEU UMA DATA PARA PAGAR nas mensagens que este turno responde (as dela depois da
 * última resposta nossa), com o preço já dito.
 *
 * Medido em 08/10/2026, na primeira conversa depois de a escada passar a descer na 1ª
 * reclamação: a agente ofereceu R$ 100, a pessoa respondeu "não tenho nada agora, só dia 27", e a
 * agente encerrou com "quando o dinheiro entrar, me chama" — sem valor e sem agendar retorno. O
 * roteiro mandava agendar; quem decide o molde do turno é o código (`bloco-do-prompt.ts`).
 */
export function deuDataParaPagar(mensagens: readonly MensagemParaContar[]): boolean {
  const msgs = expandirHistoricoColado(mensagens);
  if (!msgs.some((m) => m.direction === "outbound" && PRECO_DITO.test(m.body ?? ""))) return false;
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const m = msgs[i]!;
    if (m.direction !== "inbound") break;
    const corpo = m.body ?? "";
    if (DATA_CERTA.test(corpo) || (DATA_SOLTA.test(corpo) && FALA_DE_PAGAR.test(corpo))) return true;
  }
  return false;
}

const VALORES_EM_REAIS = /R\$\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?/g;

/** A fala é sobre uma parte do preço (entrada, restante), não sobre o preço. */
const FALA_DE_PARTE = /\bentrada\b|\bentra\s+com\b|\brestante\b/i;

/**
 * O VALOR COMBINADO — o último valor da escada que a agente disse, quando ele é um DEGRAU
 * (abaixo do valor de venda). `null` = ela ainda está no valor de venda, ou não disse preço.
 *
 * Existe para o retorno agendado: quem fecha por um degrau e só pode pagar em outra data tem
 * de reencontrar ESSE valor semanas depois, quando as reclamações que liberaram o degrau já
 * saíram da janela de histórico e a contagem voltou a zero.
 *
 * Só conta valor que É da escada: a mesma mensagem costuma citar a referência de mercado
 * ("R$ 380 a R$ 600") e a parcela ("12x de menos de R$ 15"), e nenhuma das duas é o preço.
 */
export function valorCombinadoNaConversa(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  mensagens: readonly MensagemParaContar[],
): number | null {
  const daEscada = new Set<number>([c.list_price_cents, ...c.steps.map((s) => s.price_cents)]);
  const msgs = expandirHistoricoColado(mensagens);
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const m = msgs[i]!;
    if (m.direction !== "outbound") continue;
    // Fala de entrada/restante cita PARTE do preço, não o preço: um lead (04/11/2026) ouviu R$ 130, fechou "entrada de
    // R$ 50" — que coincide com um degrau — e o total virou R$ 50, com "restante de R$ 4".
    if (FALA_DE_PARTE.test(m.body ?? "")) continue;
    let ultimo: number | null = null;
    for (const achado of (m.body ?? "").matchAll(VALORES_EM_REAIS)) {
      const cents = Number(achado[1]!.replace(/\./g, "")) * 100 + Number(achado[2] ?? "0");
      if (daEscada.has(cents)) ultimo = cents;
    }
    if (ultimo !== null) return ultimo < c.list_price_cents ? ultimo : null;
  }
  return null;
}

/**
 * O valor combinado que VALE neste turno: o que foi guardado com o retorno, desde que ainda
 * seja um degrau da escada em vigor. Se o dono mudou os valores depois, o combinado antigo
 * não fura o piso novo — a escada atual manda.
 */
export function combinadoEmVigor(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  guardado: number | null | undefined,
): number | null {
  if (guardado === null || guardado === undefined) return null;
  return c.steps.some((s) => s.price_cents === guardado) ? guardado : null;
}
/**
 * ENTRADA HOJE + RESTANTE NUMA DATA — a proposta que vem da própria pessoa.
 *
 * Medido em produção em 11/10/2026: "tenho apenas 50 reais" e, em seguida, "posso te mandar o
 * restante dia 30". A escada só conhece "um valor, à vista": a agente respondeu com parcelamento no
 * cartão e a venda parou ali. Quem oferece uma parte agora e dá a data do resto fechou a compra.
 *
 * Só existe quando as DUAS coisas estão na conversa: o valor que ela disse ter (`valorQueAPessoaTem`)
 * e a data, nas mensagens que este turno responde (`deuDataParaPagar`). A entrada é o maior degrau
 * que cabe no que ela tem, e o restante (venda − entrada) também precisa ser um degrau — é o que
 * garante que os dois valores têm link de pagamento. Sem par que feche, devolve `null` e a escada
 * de sempre segue valendo. O valor total NÃO muda: entrada + restante = valor de venda.
 */
export function entradaComRestante(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  mensagens: readonly MensagemParaContar[],
): { entradaCents: number; restanteCents: number } | null {
  const tem = valorQueAPessoaTem(mensagens);
  if (tem === null || tem >= c.list_price_cents) return null;
  if (!deuDataParaPagar(mensagens)) return null;
  const degraus = new Set(c.steps.map((s) => s.price_cents));
  const candidatas = [...degraus].filter((v) => v <= tem && degraus.has(c.list_price_cents - v)).sort((a, b) => b - a);
  const entradaCents = candidatas[0];
  return entradaCents === undefined ? null : { entradaCents, restanteCents: c.list_price_cents - entradaCents };
}

/**
 * A ENTRADA QUE A AGENTE PROPÕE — antes de dar desconto.
 *
 * A pessoa disse quanto tem hoje e ainda não falou de data. A escada responderia com o próximo
 * degrau (desconto). Antes disso vale propor o que mantém o valor da venda: ela entra com o que tem
 * e o restante fica para um dia que ela escolher. Proposta feita UMA vez: se a agente já falou em
 * "restante" depois do preço e a pessoa não deu data, a escada de sempre segue (ela recusou o prazo).
 *
 * `null` quando ela já deu a data (aí é `entradaComRestante`), quando não disse valor, ou quando não
 * há par entrada/restante que feche nos degraus.
 */
export function entradaAPropor(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  mensagens: readonly MensagemParaContar[],
): { entradaCents: number; restanteCents: number } | null {
  const tem = valorQueAPessoaTem(mensagens);
  if (tem === null || tem >= c.list_price_cents) return null;
  if (deuDataParaPagar(mensagens)) return null;
  const msgs = expandirHistoricoColado(mensagens);
  const primeiroPreco = msgs.findIndex((m) => m.direction === "outbound" && PRECO_DITO.test(m.body ?? ""));
  if (msgs.some((m, i) => i > primeiroPreco && m.direction === "outbound" && /\brestante\b/i.test(m.body ?? ""))) return null;
  const degraus = new Set(c.steps.map((s) => s.price_cents));
  const candidatas = [...degraus].filter((v) => v <= tem && degraus.has(c.list_price_cents - v)).sort((a, b) => b - a);
  const entradaCents = candidatas[0];
  return entradaCents === undefined ? null : { entradaCents, restanteCents: c.list_price_cents - entradaCents };
}

/** A pessoa se compromete a pagar AGORA: "te mando agora", "pago hoje", "faço o Pix já". */
const COMPROMISSO_DE_AGORA =
  /\b(?:mando|pago|fa[çc]o|transfiro|passo|envio)\b[^.\n]{0,24}\b(?:agora|j[áa]|hoje|na\s+hora)\b|\b(?:agora|hoje|na\s+hora)\b[^.\n]{0,16}\b(?:mando|pago|fa[çc]o|transfiro)\b/i;

/**
 * O VALOR QUE A PESSOA OFERECEU PAGAR AGORA — e que a agente aceita na hora, sem esperar as rodadas da escada.
 *
 * Medido em 10/10/2026: um lead escreveu "deixa pra mim por 80" e "eu te mando agora". A escada mandava defender
 * o valor cheio na primeira rodada; a agente repetiu R$ 130 e a conversa acabou com o dinheiro na mão dele.
 *
 * A diferença para `valorQueAPessoaTem` é o COMPROMISSO: "só tenho 50" abre a negociação e segue a escada, um
 * degrau por rodada (a regra de 09/10 continua valendo). "80, te mando agora" é uma oferta de compra: o valor
 * aceito é o maior degrau que cabe no que ela ofereceu. Abaixo do menor degrau não há o que aceitar.
 *
 * Quem chama garante a ordem: a entrada + restante é proposta ANTES (`entradaAPropor`), porque mantém o valor da
 * venda. Esta função só diz se há oferta de pagar agora, e de quanto.
 */
export function valorOferecidoParaPagarAgora(
  c: Pick<PricingConfig, "list_price_cents" | "steps">,
  mensagens: readonly MensagemParaContar[],
): number | null {
  const tem = valorQueAPessoaTem(mensagens);
  if (tem === null || tem >= c.list_price_cents) return null;
  const msgs = expandirHistoricoColado(mensagens);
  // A rodada: o que a pessoa escreveu depois da última fala da agente.
  const rodada: string[] = [];
  for (let i = msgs.length - 1; i >= 0 && msgs[i]!.direction === "inbound"; i -= 1) rodada.unshift(msgs[i]!.body ?? "");
  if (!COMPROMISSO_DE_AGORA.test(rodada.join("\n"))) return null;
  const cabem = c.steps.map((s) => s.price_cents).filter((v) => v <= tem);
  return cabem.length === 0 ? null : Math.max(...cabem);
}

/**
 * A ENTRADA NO VALOR QUE A PESSOA DISSE, AGORA — "só tenho 90 no Pix" vira o Pix de R$ 90 neste turno.
 *
 * Medido em 12/10/2026: um lead escreveu "só tenho 90 no Pix" e a agente respondeu "você entra com R$ 80 hoje" e
 * perguntou o dia do restante, sem mandar cobrança. A regra anterior (`entradaAPropor`) só aceitava entrada que
 * fosse um degrau cujo complemento também fosse degrau, e pedia a data antes do Pix: deixou R$ 10 na mesa e
 * pôs uma pergunta entre a pessoa e o pagamento. Decisão do dono no mesmo dia: gerar o Pix no valor que a pessoa
 * disse e deixar o restante para depois.
 *
 * Abaixo do menor degrau a entrada só vale na SEGUNDA vez (ver o comentário no corpo): primeiro a agente segura o
 * menor valor.
 *
 * A régua: o valor tem de estar na RODADA ATUAL (o que ela escreveu depois da última fala da agente), ser menor
 * que o valor de venda e não ficar abaixo da entrada mínima — a entrada paga inicia a entrega do produto inteiro.
 * Sem mínimo configurado, vale o menor degrau da escada; sem escada nem mínimo, não há entrada.
 */
export function entradaImediata(
  c: Pick<PricingConfig, "list_price_cents" | "steps"> & { min_down_payment_cents?: number | undefined },
  mensagens: readonly MensagemParaContar[],
  /**
   * O valor guardado com o retorno combinado. Quem combinou dias antes já ouviu o preço, mas a fala dele saiu da
   * janela de mensagens: sem esta referência, "tenho 30 hoje" não virava entrada e a agente respondia "hoje não
   * precisa fechar nada" (medido em 09/11/2026). Só entra quando a janela não tem preço nenhum.
   */
  valorDoCombinadoCents?: number | null,
): { entradaCents: number; restanteCents: number; combinadaAntes?: true } | null {
  let msgs = expandirHistoricoColado(mensagens);
  let primeiroPreco = msgs.findIndex((m) => m.direction === "outbound" && PRECO_DITO.test(m.body ?? ""));
  if (primeiroPreco === -1 && valorDoCombinadoCents) {
    msgs = [{ direction: "outbound", body: `O seu valor combinado é ${reais(valorDoCombinadoCents)}.` }, ...msgs];
    primeiroPreco = 0;
  }
  if (primeiroPreco === -1) return null;
  // A ENTRADA JÁ COMBINADA CONTINUA VALENDO: ela disse "50", a agente fechou, e no turno seguinte ela perguntou outra
  // coisa. Sem isto a entrada sumia do turno, a cobrança dela não era mais liberada e a agente passou uma hora dizendo
  // "a chave vai aqui embaixo" sem chave nenhuma (Ana, 02/11/2026). Só com entrada mínima configurada.
  // O TOTAL é o valor que a agente disse por último antes da rodada, não o valor de venda: Edna (04/11/2026) ouviu
  // R$ 100, disse "dou 50" e recebeu "restante de R$ 80" — R$ 130 no total.
  // Sem as falas da própria entrada: "entra com R$ 50" cita um degrau, e o total da entrada seguinte virava R$ 50.
  const totalAntesDe = (inicio: number) =>
    valorCombinadoNaConversa(c, msgs.slice(0, inicio).filter((m) => m.direction !== "outbound" || !FALA_DA_ENTRADA.test(m.body ?? ""))) ??
    c.list_price_cents;
  // "Faz em 2x?" no Pix é metade agora: Ademir (04/11/2026) pediu, a agente disse que sim e nunca mandou a chave.
  // "Só se fosse 50%" é a parte que ela consegue pagar, e vira entrada no mesmo valor (Clarice, 22/12/2026: a agente
  // tinha acabado de perguntar "quanto você tem hoje?", leu desconto e repetiu "sem desconto" — a venda foi embora).
  const leitura = rodadasDeValor(msgs, primeiroPreco, (inicio, texto) => {
    if (pedeMetade(texto)) return Math.ceil(totalAntesDe(inicio) / 200) * 100;
    const pct = percentualQueConsegue(texto);
    return pct === null ? null : Math.ceil((totalAntesDe(inicio) * pct) / 10000) * 100;
  });
  if (leitura === null) return null;
  if (leitura.atual === null && c.min_down_payment_cents !== undefined) {
    const aceito = leitura.aceitoAntes();
    if (aceito !== null) {
      const total = totalAntesDe(aceito.inicio);
      if (aceito.cents >= c.min_down_payment_cents && aceito.cents < total) {
        return { entradaCents: aceito.cents, restanteCents: total - aceito.cents, combinadaAntes: true };
      }
    }
  }
  const total = totalAntesDe(leitura.inicioDaAtual);
  const menorDegrau = c.steps.length > 0 ? Math.min(...c.steps.map((s) => s.price_cents)) : undefined;
  const minimo = c.min_down_payment_cents ?? menorDegrau;
  if (minimo === undefined) return null;
  const piso = menorDegrau ?? minimo;
  let dito = leitura.atual;
  // Quem configurou entrada mínima fecha no valor dito, sem pedir para completar. Decisão do dono em 01/11/2026: Marli
  // escreveu "Pago 30 Hj" e ouviu "30 não fica a entrada".
  const fechaNoValorDito = dito !== null && c.min_down_payment_cents !== undefined;
  if (!fechaNoValorDito && (dito === null || dito < piso)) {
    // ABAIXO DO MENOR VALOR: a primeira vez não é entrada — a agente segura o menor valor e pergunta se ela
    // consegue completar (medido em 12/10: quem disse 30 voltou com 50 e pagou). Só quando ela volta dizendo que
    // não consegue, ou repete um valor baixo, é que o valor dela vira entrada e o restante fica para depois.
    const jaSegurou = leitura.anterioresAbaixoDe(piso);
    if (jaSegurou === null) return null;
    if (dito === null) {
      if (!NAO_CONSEGUE_MAIS.test(leitura.textoDaRodada)) return null;
      dito = jaSegurou;
    }
  }
  if (dito === null || dito < minimo || dito >= total) return null;
  return { entradaCents: dito, restanteCents: total - dito };
}

/** "Faz em 2x?", "dá pra dividir em duas vezes?". */
const EM_DUAS_VEZES = /\b(?:2|duas)\s*(?:x|vezes)\b/i;
/** Só é pedido de pagar em partes com fala de pagamento junto: "ele me bloqueou 2 vezes" não é. */
// "faz" só como "faz/fazer EM 2x": medido em 28/11/2026, um áudio com "duas vezes na semana… o que ele quer fazer da
// vida" virou "você entra com R$ 65 agora" na primeira resposta de quem pediu a leitura grátis.
const FALA_DE_PAGAR_EM_PARTES = /\b(?:pag|pix|parcel|divid)|\bfa(?:z|zer|ç[ao])\s+em\s+(?:2|duas)\s*(?:x|vezes)/i;
/**
 * "Metade" com fala de mandar ou de restante também é pagamento: medido em 21/11/2026, "posso te mandar a metade hoje
 * e amanhã o restante?" não liberou a entrada, e o link do cartão nunca saiu no valor da metade.
 */
const FALA_DA_METADE = /\b(?:pag|pix|fa[zç]|parcel|divid|mand|transfir|envi|restante|resto)/i;
const NEM_A_METADE = /\b(?:nem\s+|n[ãa]o\s+(?:\S+\s+){0,2})(?:a\s+)?metade\b/i;

/** Ela pede para pagar metade agora: "2x" no Pix (no cartão é parcelamento) ou "metade hoje, o restante amanhã". */
function pedeMetade(texto: string): boolean {
  if (EM_DUAS_VEZES.test(texto)) return FALA_DE_PAGAR_EM_PARTES.test(texto) && !/cart[ãa]o|cr[ée]dito/i.test(texto);
  return /\bmetade\b/i.test(texto) && FALA_DA_METADE.test(texto) && !NEM_A_METADE.test(texto);
}
/**
 * Ela diz a parte do valor que consegue em percentual ("só se fosse 50%", "pago 30%"): de 10 a 90. Fica de fora o
 * percentual que é pergunta sobre a leitura ("50% de chance dele voltar?", "100% de certeza").
 */
function percentualQueConsegue(texto: string): number | null {
  const p = /(?<![\d.,])(\d{1,2})\s*%/.exec(texto);
  if (!p || /chance|certeza|probabilidade|garant|acert|verdade|possibilidade/i.test(texto)) return null;
  const n = Number(p[1]);
  return n >= 10 && n <= 90 ? n : null;
}
/** As falas da agente que fecham ou cobram uma entrada: o valor delas não é o preço do trabalho. */
const FALA_DA_ENTRADA = /\bentrada\b|\bentra\s+com\b|\brestante\b|pagar\s+no\s+pix/i;

/** A agente disse este valor ("R$ 50", "R$ 50,00", "*R$ 47*")? */
function mencionaValor(texto: string, cents: number): boolean {
  const n = cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace(".", ",");
  return new RegExp(String.raw`R\$\s*\*?${n}(?:,00)?(?![\d,])`).test(texto);
}

/** O pagamento já caiu: a entrada combinada antes não vale mais. */
const PAGAMENTO_RECEBIDO =
  /\b(?:pagamento|pix|comprovante)\b[^.?!\n]{0,40}\b(?:caiu|confirmad[oa]|registrad[oa]|conferid[oa])\b|\brecebi\s+(?:aqui\s+)?o\s+seu\s+comprovante\b/i;

/** "Não consigo mais que isso", dito depois de a agente segurar o menor valor. */
const NAO_CONSEGUE_MAIS =
  /\bn[ãa]o\s+(consigo|consegui|tenho|d[áa]|vou conseguir|tem como|posso)\b|\bs[óo]\s+(isso|tenho isso|esse valor|consigo isso)\b|\b[ée]\s+o\s+que\s+(eu\s+)?(tenho|consigo)\b|\bn[ãa]o\s+arrumei\b/i;

/**
 * As rodadas da pessoa depois do preço (uma rodada = o que ela escreveu entre duas falas da agente) e o valor
 * que ela disse ter em cada uma. `null` = a última mensagem não é dela.
 */
function rodadasDeValor(
  msgs: readonly MensagemParaContar[],
  primeiroPreco: number,
  /** O valor de uma rodada sem número dito ("metade"), pelo índice em que ela começa e pelo texto dela. */
  semNumero?: (inicio: number, texto: string) => number | null,
) {
  const rodadas: MensagemParaContar[][] = [];
  /** As últimas falas da agente antes de cada rodada: são elas que dizem se um número sozinho responde "quanto você tem". */
  const falaAntes: MensagemParaContar[][] = [];
  /** O índice em `msgs` da primeira mensagem de cada rodada. */
  const inicios: number[] = [];
  let aberta: MensagemParaContar[] | null = null;
  let ultimasFalas: MensagemParaContar[] = [msgs[primeiroPreco]!];
  for (let j = primeiroPreco + 1; j < msgs.length; j += 1) {
    const m = msgs[j]!;
    if (m.direction === "inbound") {
      if (aberta === null) {
        rodadas.push((aberta = []));
        falaAntes.push(ultimasFalas);
        inicios.push(j);
      }
      aberta.push(m);
    } else if (m.direction === "outbound") {
      aberta = null;
      ultimasFalas = [...ultimasFalas, m].slice(-3);
    }
  }
  if (aberta === null || rodadas.length === 0) return null;
  const valorDa = (i: number) =>
    valorQueAPessoaTem([msgs[primeiroPreco]!, ...falaAntes[i]!, ...rodadas[i]!]) ??
    semNumero?.(inicios[i]!, rodadas[i]!.map((m) => m.body ?? "").join("\n")) ??
    null;
  const atual = rodadas[rodadas.length - 1]!;
  return {
    /**
     * O valor da rodada anterior mais recente em que ela disse um valor, SE a agente o aceitou (repetiu o valor na
     * resposta) e nada foi pago depois. `null` quando o último valor dito não foi aceito, ou já foi pago.
     */
    aceitoAntes: (): { cents: number; inicio: number } | null => {
      for (let i = rodadas.length - 2; i >= 0; i -= 1) {
        const v = valorDa(i);
        if (v === null) continue;
        const resposta = (falaAntes[i + 1] ?? []).map((m) => m.body ?? "").join("\n");
        if (!mencionaValor(resposta, v)) return null;
        const depois = msgs.slice(msgs.indexOf(rodadas[i]![rodadas[i]!.length - 1]!) + 1);
        const pagou = depois.some((m) => m.direction === "outbound" && PAGAMENTO_RECEBIDO.test(m.body ?? ""));
        return pagou ? null : { cents: v, inicio: inicios[i]! };
      }
      return null;
    },
    atual: valorDa(rodadas.length - 1),
    inicioDaAtual: inicios[rodadas.length - 1]!,
    textoDaRodada: atual.map((m) => m.body ?? "").join("\n"),
    /** O último valor abaixo de `piso` dito numa rodada ANTERIOR (a agente já respondeu a ele), ou `null`. */
    anterioresAbaixoDe: (piso: number): number | null => {
      for (let i = rodadas.length - 2; i >= 0; i -= 1) {
        const v = valorDa(i);
        if (v !== null && v < piso) return v;
      }
      return null;
    },
  };
}

/**
 * Ela disse AGORA, pela primeira vez, um valor abaixo do menor valor por que o produto sai: o turno em que a
 * agente segura esse menor valor antes de aceitar entrada (`blocoDoValorAbaixoDoPiso`).
 */
export function valorAbaixoDoPisoAgora(
  c: Pick<PricingConfig, "list_price_cents" | "steps"> & { min_down_payment_cents?: number | undefined },
  mensagens: readonly MensagemParaContar[],
): { ditoCents: number; pisoCents: number } | null {
  const msgs = expandirHistoricoColado(mensagens);
  const primeiroPreco = msgs.findIndex((m) => m.direction === "outbound" && PRECO_DITO.test(m.body ?? ""));
  if (primeiroPreco === -1 || c.steps.length === 0) return null;
  const leitura = rodadasDeValor(msgs, primeiroPreco);
  // Com entrada mínima, o que se segura é ela: acima dela o valor dito já fecha (`entradaImediata`).
  const piso = c.min_down_payment_cents ?? Math.min(...c.steps.map((s) => s.price_cents));
  if (leitura === null || leitura.atual === null || leitura.atual >= piso) return null;
  if (leitura.anterioresAbaixoDe(piso) !== null) return null;
  return { ditoCents: leitura.atual, pisoCents: piso };
}
