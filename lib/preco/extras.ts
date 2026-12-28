/**
 * COBRANÇAS AVULSAS — o que o agente vende À PARTE do produto principal, por Pix, dentro da conversa.
 *
 * ─── Por que existe ───────────────────────────────────────────────────────────────────
 * Medido em produção (08 a 12/10/2026): 146 conversas pediram uma pergunta nova depois da leitura gratuita e
 * o agente falou do valor da pergunta 3 vezes. Quase metade de tudo o que ele escreveu foi para quem já tinha
 * recebido a leitura e não pagou nada. Duas travas do sistema impediam a cobrança: o piso de preço do turno
 * vetava qualquer valor menor que o do produto principal, e o roteiro mandava chamar uma pessoa para passar a
 * chave Pix — com a equipe ocupada, a venda de R$ 15 morria numa fila.
 *
 * ─── Como funciona ────────────────────────────────────────────────────────────────────
 * O operador cadastra cada cobrança avulsa com nome, valor e QUANDO cobrar. O bloco do turno as lista para o
 * agente. Para cobrar, o agente escreve, sozinho num balão, a marca `[[PIX: nome]]`; o envio troca a marca
 * pela instrução e pelo código do Pix daquele valor (`pix-do-extra-no-envio.ts`). O modelo nunca escolhe o
 * valor e nunca digita código. Se a cobrança não sair, o envio é recusado: marca crua não chega à pessoa.
 *
 * O pagamento NÃO marca a pessoa como compradora do produto principal: o aviso grava a receita com
 * `metadata.extra`, e o turno seguinte lê esse pagamento e diz ao agente o que foi pago e quando.
 *
 * Tudo aqui é puro.
 */
import type { Extra, PricingConfig } from "./tipos";
import { reais } from "./tipos";
import { comoEntregarRelatorio, legendaDoRelatorio } from "./relatorio-pronto";
import { baloesPelaChave, instrucaoDoPixCopiaECola, linhaDoLinkDePagamento } from "@/lib/pagamentos/como-pagar-pix";
import { pelaMeta, type MetaDoMes } from "@/lib/venda/meta-do-mes";

/** "Pergunta nova" → "pergunta-nova": é o que vai na marca, nos metadados da cobrança e no registro da receita. */
export function slugDoExtra(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * A conversa JÁ falou de uma cobrança avulsa pelo nome ("pergunta nova", "sinastria amorosa") numa mensagem nossa.
 * É o que libera a cobrança para quem ainda não ouviu o preço do trabalho: medido em 21/10/2026, a agente ofereceu
 * a pergunta nova (oferta proativa, ou a própria pessoa pediu), a pessoa disse "Pergunta", e a marca de cobrança era
 * recusada porque o turno só liberava os avulsos depois do preço do trabalho — a agente passava para um humano. Pura.
 */
export function conversaFalouDeExtra(
  mensagens: readonly { direction: string; body?: string | null }[],
  extras: readonly Pick<Extra, "name" | "report">[],
): boolean {
  const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nomes = extras.flatMap((e) => nomesDoExtra(e));
  return mensagens.some((m) => m.direction === "outbound" && nomes.some((n) => semAcento(m.body ?? "").includes(n)));
}

/**
 * COBRANÇA DO QUE NINGUÉM OFERECEU (03/12/2026): a cliente combinou a entrada da *Abertura da Prosperidade* (R$ 130) e
 * recebeu a chave "R$ 297 (Prosperidade Completa)" — o modelo trocou o produto pelo extra de nome parecido, e todas as
 * travas conferiam só o valor DO extra. A marca só passa se a conversa (dos dois lados), os balões deste turno ou a
 * própria resposta já disseram o nome do extra, ou se ela pediu outra pergunta. O motivo volta ao modelo. Pura.
 */
export function cobrancaDeExtraNaoOfertado(
  corpo: string,
  extras: readonly Extra[],
  mensagens: readonly { direction: string; body?: string | null }[],
): string | null {
  const marca = marcaDeExtraNoCorpo(corpo, extras);
  if (marca.tipo !== "uma") return null;
  const falas = [...mensagens.map((m) => m.body ?? ""), corpo.replace(marca.texto, "")].map(semAcentoMinusculo);
  if (nomesDoExtra(marca.extra).some((n) => falas.some((f) => f.includes(n)))) return null;
  if (/pergunta/.test(semAcentoMinusculo(marca.extra.name)) && elaPediuPerguntaNova(mensagens)) return null;
  return (
    `A conversa nunca ofereceu *${marca.extra.name}*: não cobre isso. Cobre o que foi combinado com ela ` +
    `(confira o produto e o valor nas mensagens acima) e, se for o trabalho principal, use a cobrança dele, não a marca [[PIX: …]].`
  );
}

/**
 * ELA PEDIU OUTRA PERGUNTA (decisão do dono, 02/12/2026): quem pergunta o valor de uma pergunta, ou diz que quer fazer
 * outra, já tem o desejo — vende-se a Pergunta na hora, antes do trabalho. Medido no mesmo dia: "amiga, qual o valor pra
 * fazer mais pergunta?" ficou sem resposta, ouviu R$ 130 e foi "analisar". "Posso fazer uma pergunta?" sozinho não conta.
 */
export function elaPediuPerguntaNova(mensagens: readonly { direction: string; body?: string | null }[]): boolean {
  const preco = "(valor|preco|quanto|custa|cobra)";
  const pedido = new RegExp(
    `${preco}[^.?!]{0,40}pergunt|pergunt[^.?!]{0,40}${preco}|(outra|mais uma|mais|nova|segunda) pergunta`,
  );
  const recusa = /\bnao\b[^.?!]{0,20}pergunt/; // "no momento não mais perguntas"
  return mensagens.some((m) => {
    const fala = semAcentoMinusculo(m.body ?? "");
    return m.direction === "inbound" && pedido.test(fala) && !recusa.test(fala);
  });
}

/**
 * COMO A CONVERSA CHAMA A COBRANÇA: o nome e o título que ela leva na capa. Medido em 01/11/2026: a "Sinastria Amorosa" é
 * oferecida como "Código da Conexão", e nada ligava os dois nomes. Sem preço dito, o bloco das cobranças não entrava e a
 * agente disse R$ 130 por um produto de R$ 37; nem a trava do valor reconhecia a frase. Em minúsculas e sem acento.
 */
export function nomesDoExtra(extra: Pick<Extra, "name" | "report">): string[] {
  return [extra.name, extra.report?.title ?? ""]
    .map((n) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/^(?:o|a|os|as)\s+/, ""))
    .filter((n) => n.length >= 6);
}

const semAcentoMinusculo = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function falaTemPalavra(fala: string, palavra: string): boolean {
  const p = semAcentoMinusculo(palavra).trim();
  if (p.length < 2) return false;
  const escapada = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(?:^|[^a-z0-9])${escapada}(?:[^a-z0-9]|$)`).test(semAcentoMinusculo(fala));
}

/**
 * A COBRANÇA DO TEMA DELA: a primeira cobrança (na ordem do operador) cujas palavras (`themes`) aparecem no que ela disse,
 * olhando da mensagem mais nova para a mais velha — o assunto de agora vence o do começo da conversa. `null` = nenhuma
 * cobrança tem palavra que case. Medido em 23/11/2026, 14 dias: quem escolhia a oferta pequena olhava só o PREÇO, e a
 * mais barata (R$ 15) saía para quem falou de filho ou de traição; 109 conversas falaram de filho e nenhuma ouviu a
 * cobrança do filho, e o relatório do casal, que converte 4× mais, chegou a 10 de 474 conversas sobre "ele". Pura.
 */
export function cobrancaDoTema<E extends Pick<Extra, "themes" | "name">>(
  extras: readonly E[],
  mensagens: readonly { direction: string; body?: string | null }[],
  /** Mais de uma cobrança casa com a mesma fala: vai a mais atrás da meta do mês (`lib/venda/meta-do-mes.ts`). */
  meta?: MetaDoMes | null,
): E | null {
  const comPalavras = extras.filter((e) => (e.themes ?? []).length > 0);
  if (comPalavras.length === 0) return null;
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    const m = mensagens[i]!;
    if (m.direction !== "inbound" || !m.body) continue;
    const achadas = comPalavras.filter((e) => (e.themes ?? []).some((p) => falaTemPalavra(m.body ?? "", p)));
    if (achadas.length > 0) return pelaMeta(achadas, (e) => e.name, meta)[0]!;
  }
  return null;
}

/**
 * A COBRANÇA DA VEZ: a do tema dela (`cobrancaDoTema`) ou, sem tema, a primeira da lista na ordem do operador. Medido em
 * 24/11/2026: sem tema saía a mais barata, o Sentimento da Fotografia (R$ 15), que pede uma foto que a pessoa nem mandou,
 * para quem tinha dito "voltaria com ele". A ordem da lista é decisão do operador; o preço não diz o que cabe. Pura.
 */
export function cobrancaDaVez<E extends Pick<Extra, "themes" | "name">>(
  extras: readonly E[],
  mensagens: readonly { direction: string; body?: string | null }[],
  meta?: MetaDoMes | null,
): E | null {
  return cobrancaDoTema(extras, mensagens, meta) ?? pelaMeta(extras, (e) => e.name, meta)[0] ?? null;
}

/**
 * A OFERTA PEQUENA DE HOJE: a cobrança avulsa de entrega única (sem período) da vez (`cobrancaDaVez`) — se a conversa
 * ainda não falou dela. Quem chama passa só as pequenas (abaixo do menor valor do trabalho). É o que a agente oferece a quem só pode pagar o trabalho
 * em outra data (`instrucaoDeFecharADataCombinada`). Pura.
 */
export function ofertaPequenaDeHoje(
  extras: readonly Extra[],
  mensagens: readonly { direction: string; body?: string | null }[],
  ouviuOMenorValor = false,
  meta?: MetaDoMes | null,
): { nome: string; precoCents: number } | null {
  const casal = ouviuOMenorValor ? extraDoCasalPronto(extras, mensagens) : null;
  if (casal) return { nome: casal.name, precoCents: casal.price_cents };
  const unicas = extras.filter((e) => e.valid_days === undefined && !conversaFalouDeExtra(mensagens, [e]));
  const mais = cobrancaDaVez(unicas, mensagens, meta);
  return mais ? { nome: mais.name, precoCents: mais.price_cents } : null;
}

/** Duas datas de nascimento na mesma mensagem dela: a dela e a da outra pessoa ("15/10/1999 … 06/10/2000"). */
const DUAS_DATAS = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b[\s\S]*\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/;

/**
 * O RELATÓRIO DO CASAL JÁ TEM O QUE PRECISA: o extra que se monta pelas duas datas (`report.kind = "sinastria"`), quando ela
 * já mandou as duas e a conversa ainda não falou dele. Medido em 04/11/2026: em 3 dias, 68 conversas trouxeram as duas
 * datas e 1 ouviu a oferta; 22 chegaram ao menor valor do trabalho, onde o roteiro manda oferecê-lo, e receberam a
 * cobrança mais barata, porque quem escolhia a oferta pequena só olhava o preço.
 */
export function extraDoCasalPronto(
  extras: readonly Extra[],
  mensagens: readonly { direction: string; body?: string | null }[],
): Extra | null {
  const casal = extras.find((e) => e.report?.kind === "sinastria" && e.valid_days === undefined);
  if (!casal || conversaFalouDeExtra(mensagens, [casal])) return null;
  return mensagens.some((m) => m.direction === "inbound" && DUAS_DATAS.test(m.body ?? "")) ? casal : null;
}

export function extrasDaConfig(pricing: Pick<PricingConfig, "enabled" | "extras"> | null | undefined): Extra[] {
  return pricing?.enabled ? (pricing.extras ?? []) : [];
}

/** A marca que o agente escreve para pedir a cobrança. */
export const marcaDoExtra = (nome: string): string => `[[PIX: ${nome}]]`;

const MARCA = /\[\[\s*PIX\s*:\s*([^\]\n]{1,80}?)\s*\]\]/gi;

/**
 * VÁRIAS DE UMA VEZ: `[[PIX: Pergunta nova x3]]` cobra três perguntas num Pix só. Pedido do dono em 20/10/2026: quem
 * tem três perguntas pagava uma, esperava a resposta, pagava a outra — três Pix, três esperas, e a venda esfriava no
 * meio. Só para a cobrança de uso único (a de período, como o acompanhamento, não se multiplica).
 */
const QUANTIDADE = /^(.*?)\s*[x×]\s*(\d{1,3})$/i;
/** O teto de unidades numa cobrança: o mesmo múltiplo que a trava do valor dito aceita (`valor-do-extra.ts`). */
export const MAXIMO_DE_UNIDADES = 10;

/** `[[PIX: Pergunta nova x3]]`: a marca de várias unidades. */
export const marcaDoExtraEmLote = (nome: string, quantidade: number): string => `[[PIX: ${nome} x${quantidade}]]`;

export type MarcaNoCorpo =
  | { tipo: "nenhuma" }
  | { tipo: "uma"; extra: Extra; texto: string; quantidade: number }
  | { tipo: "invalida"; motivo: string };

/** Lê a marca de cobrança do corpo: nenhuma, exatamente uma de um extra conhecido, ou um erro com o motivo. */
export function marcaDeExtraNoCorpo(corpo: string, extras: readonly Extra[]): MarcaNoCorpo {
  const achadas = [...corpo.matchAll(MARCA)];
  if (achadas.length === 0) return { tipo: "nenhuma" };
  const nomes = extras.map((e) => `"${e.name}"`).join(", ");
  if (achadas.length > 1) return { tipo: "invalida", motivo: "Mande UMA cobrança por resposta." };
  const bruto = (achadas[0]![1] ?? "").trim();
  const emLote = QUANTIDADE.exec(bruto);
  const quantidade = emLote ? Number(emLote[2]) : 1;
  const pedido = slugDoExtra(emLote ? emLote[1]! : bruto);
  const extra = extras.find((e) => slugDoExtra(e.name) === pedido);
  if (!extra) {
    return {
      tipo: "invalida",
      motivo: nomes === "" ? "Não há cobrança avulsa configurada: não use a marca [[PIX: …]]." : `Cobrança desconhecida. As que existem são: ${nomes}. Escreva o nome exatamente assim.`,
    };
  }
  if (quantidade < 1 || quantidade > MAXIMO_DE_UNIDADES) {
    return { tipo: "invalida", motivo: `Numa cobrança cabem de 1 a ${MAXIMO_DE_UNIDADES} unidades.` };
  }
  if (quantidade > 1 && (extra.valid_days ?? 1) > 1) {
    return { tipo: "invalida", motivo: `*${extra.name}* vale por um período e não se cobra em quantidade: use ${marcaDoExtra(extra.name)}.` };
  }
  return { tipo: "uma", extra, texto: achadas[0]![0], quantidade };
}

/**
 * O valor de uma cobrança com a quantidade. Com tabela (`quantity_prices`), o preço fechado daquela quantidade; acima da
 * maior da tabela, soma o maior grupo e o que sobrar (com 4 por R$ 17 e 1 por R$ 7, 5 custam R$ 24). Sem tabela, o preço
 * cadastrado vezes as unidades.
 */
export function valorDaCobranca(extra: Pick<Extra, "price_cents" | "quantity_prices">, quantidade = 1): number {
  const tabela = extra.quantity_prices ?? [];
  if (quantidade <= 1 || tabela.length === 0) return extra.price_cents * quantidade;
  const exata = tabela.find((q) => q.quantity === quantidade);
  if (exata) return exata.price_cents;
  const maior = tabela.filter((q) => q.quantity < quantidade).sort((a, b) => b.quantity - a.quantity)[0];
  return maior ? maior.price_cents + valorDaCobranca(extra, quantidade - maior.quantity) : extra.price_cents * quantidade;
}

/** Tem preço fechado por quantidade. */
export const temPrecoPorQuantidade = (extra: Pick<Extra, "quantity_prices">): boolean => (extra.quantity_prices ?? []).length > 0;

/** Todos os totais que esta cobrança pode ter, de 1 ao teto de unidades. */
export const totaisDoExtra = (extra: Pick<Extra, "price_cents" | "quantity_prices">): number[] =>
  Array.from({ length: MAXIMO_DE_UNIDADES }, (_, i) => valorDaCobranca(extra, i + 1));

/** "Pergunta nova" ou "3× Pergunta nova": o nome que vai na cobrança. */
export const descricaoDaCobranca = (extra: Pick<Extra, "name">, quantidade = 1): string =>
  quantidade > 1 ? `${quantidade}× ${extra.name}` : extra.name;

/**
 * Troca o balão da marca pela instrução e pelo código, cada um no seu balão. O texto que vinha junto da marca
 * (o modelo às vezes escreve uma frase antes) é preservado no balão anterior. Pura.
 */
export function corpoComPixDoExtra(
  corpo: string,
  marca: { extra: Extra; texto: string; quantidade?: number },
  copiaECola: string | null,
  /** Link de cartão do mesmo valor, para quem não tem saldo no Pix. Ausente = só o Pix. */
  linkDoCartao?: string | null,
  /** A chave da empresa, quando o Pix sai por ela: vai a chave para copiar no lugar do código. */
  pelaChave?: { chave: string; titular: string; tipo?: string | null } | null,
): string {
  const baloes = corpo.split(/\n{2,}/);
  const i = baloes.findIndex((b) => b.includes(marca.texto));
  if (i < 0) return corpo;
  const resto = baloes[i]!.replace(marca.texto, "").trim();
  const quantidade = marca.quantidade ?? 1;
  // Com várias unidades, o total vem com o que ele paga: "*R$ 15* (3× Pergunta nova)".
  const valor =
    quantidade > 1
      ? `*${reais(valorDaCobranca(marca.extra, quantidade))}* (${descricaoDaCobranca(marca.extra, quantidade)})`
      : `*${reais(marca.extra.price_cents)}*`;
  const novos: string[] = [];
  // O nome vai SEMPRE, mesmo com uma unidade: é por ele que o comprovante sabe qual produto foi pago. Medido em
  // 02/11/2026: três produtos a R$ 60 (o degrau do trabalho, o Acompanhamento e a Reconstrução do Casamento), e o
  // valor sozinho mandava todo comprovante de R$ 60 para a equipe (`conferirComprovante`).
  const comNome = `${reais(valorDaCobranca(marca.extra, quantidade))} (${descricaoDaCobranca(marca.extra, quantidade)})`;
  if (copiaECola) {
    novos.push(instrucaoDoPixCopiaECola(comNome, "o nome da empresa de pagamentos"), copiaECola);
  }
  if (pelaChave) {
    novos.push(...baloesPelaChave(comNome, pelaChave.chave, pelaChave.titular, pelaChave.tipo));
  }
  if (linkDoCartao) {
    novos.push(
      copiaECola || pelaChave
        ? linhaDoLinkDePagamento(linkDoCartao)
        : `Pra pagar no cartão de crédito, valor ${valor}, é por este link: ${linkDoCartao}`,
    );
  }
  if (novos.length === 0) return corpo;
  return [...baloes.slice(0, i), ...(resto ? [resto] : []), ...novos, ...baloes.slice(i + 1)].join("\n\n");
}

/** A referência da cobrança: a mesma conversa pedindo o mesmo extra na mesma hora recebe o MESMO Pix. */
export function referenciaDoExtra(conversaId: string, extra: Extra, agora: Date, quantidade = 1, pagamentosAntes = 0): string {
  // A unidade sozinha mantém a referência de antes: um Pix já criado nesta hora segue sendo o mesmo. Depois de um
  // pagamento, a cobrança seguinte é OUTRA (`pagamentosAntes`, ver `pagamentosRecentesDoContato`).
  const lote = quantidade > 1 ? `-x${quantidade}` : "";
  const depois = pagamentosAntes > 0 ? `-p${pagamentosAntes}` : "";
  return `extra-${conversaId}-${slugDoExtra(extra.name)}-${extra.price_cents}${lote}-${Math.floor(agora.getTime() / 3_600_000)}${depois}`;
}

/** Um extra pago há pouco, lido do livro de receita. */
export interface ExtraPago {
  slug: string;
  /** "HH:MM", no fuso da organização. */
  hora: string;
  /** "DD/MM" do pagamento e quantos dias inteiros se passaram desde ele. Ausentes = pagamento de hoje. */
  dia?: string;
  diasAtras?: number;
  /** "DD/MM" em que um período pago termina; calculado por quem lê o livro de receita. */
  ateDia?: string;
  /** Há quantos minutos o pagamento caiu. Hora de relógio confunde o modelo quando o fuso da organização não é o da conversa. */
  minutosAtras?: number;
  /** Quantas unidades foram pagas nessa cobrança (`[[PIX: nome x3]]`). Ausente = uma. */
  quantidade?: number;
}

/** Até quantos dias atrás vale a pena ler pagamentos: o maior período entre os extras, e no mínimo um dia. */
export function janelaDeLeituraDosExtras(extras: readonly Extra[]): number {
  return Math.max(1, ...extras.map((e) => e.valid_days ?? 1));
}

/**
 * O bloco das cobranças avulsas. Só entra depois que a oferta principal foi apresentada (ou para quem já
 * comprou): antes disso, cobrar uma pergunta atropelaria a venda do produto principal.
 */
/**
 * O relatório pago já saiu? O PDF vai como documento com a legenda "📜 <título>" (`legendaDoRelatorio`). Medido em
 * 03/12/2026: a Marlene pagou o Código da Conexão às 9h54, a agente disse "já está sendo montado" e a frase dela mesma
 * a convenceu de que tinha entregado — às 18h46 a cliente perguntou "cadê?". A fala da agente não é prova; o arquivo é.
 * Sem `minutosAtras` (pagamento de outro dia) vale qualquer envio desde o início das mensagens. Um PDF por unidade
 * paga (`quantidade`): duas sinastrias pagas juntas são dois PDFs, e um PDF de uma compra anterior não conta.
 */
export function relatorioJaSaiu(
  extra: Extra,
  pago: Pick<ExtraPago, "minutosAtras" | "quantidade">,
  mensagens: ReadonlyArray<{ direction: string; body?: string | null; sent_at?: string | null }>,
  agora: Date,
): boolean {
  const legenda = legendaDoRelatorio(extra);
  const desde = pago.minutosAtras === undefined ? 0 : agora.getTime() - (pago.minutosAtras + 1) * 60_000;
  const enviados = mensagens.filter(
    (m) => m.direction === "outbound" && (m.body ?? "").trim().startsWith(legenda) && (!m.sent_at || new Date(m.sent_at).getTime() >= desde),
  ).length;
  return enviados >= (pago.quantidade ?? 1);
}

export function blocoDosExtras(
  extras: readonly Extra[],
  pagos: readonly ExtraPago[] = [],
  /** As mensagens do turno: é delas que sai se o relatório pago já foi enviado (`relatorioJaSaiu`). */
  mensagens: ReadonlyArray<{ direction: string; body?: string | null; sent_at?: string | null }> = [],
  agora: Date = new Date(),
): string {
  const catalogo = catalogoDosExtras(extras);
  if (catalogo === "") return "";
  const pagamentos = pagamentosDosExtras(extras, pagos, mensagens, agora);
  return pagamentos === "" ? catalogo : `${catalogo}\n${pagamentos}`;
}

/**
 * O CATÁLOGO das cobranças à parte: nome, valor, quando cobrar e como. Depende só da configuração, então é o mesmo
 * texto para toda pessoa que vê as avulsas — e por isso o turno o põe no começo dos blocos (`catalogo` em
 * `blocos-do-turno.ts`), onde o provedor o lê do cache. Medido em 21/12/2026: ~12 mil caracteres por turno pagos a
 * preço cheio porque vinham depois de blocos que mudam a cada turno.
 */
export function catalogoDosExtras(extras: readonly Extra[]): string {
  if (extras.length === 0) return "";
  const linhas = [
    "",
    "",
    "COBRANÇAS À PARTE (definidas pelo operador; o nome e o valor daqui valem mais que qualquer valor escrito antes neste prompt)",
    "- O que está abaixo NÃO faz parte do que é gratuito nem do trabalho principal. Quando a situação descrita acontecer, NÃO atenda de graça: diga o valor e cobre.",
  ];
  for (const e of extras) {
    // O valor vai dito como É DESTA cobrança: em 19/10/2026 a agente trocou o da pergunta (R$ 5) pelo do trabalho (R$ 130).
    linhas.push(
      `- *${e.name}* — ${reais(e.price_cents)} (o valor DESTA cobrança; não é o valor do trabalho principal). Quando cobrar: ${e.when} Para cobrar, escreva sozinho num balão: ${marcaDoExtra(e.name)}`,
    );
    // A conta pronta: em 20/10/2026 a agente somou 6 perguntas de R$ 5 como "R$ 35 o pacote" e defendeu o erro.
    if ((e.valid_days ?? 1) <= 1) {
      const tabela = Array.from({ length: MAXIMO_DE_UNIDADES - 1 }, (_, i) => `${i + 2} = ${reais(valorDaCobranca(e, i + 2))}`).join(", ");
      if (temPrecoPorQuantidade(e)) {
        const maior = Math.max(...(e.quantity_prices ?? []).map((q) => q.quantity));
        const opcoes = Array.from({ length: maior }, (_, i) => `${i + 1} = ${reais(valorDaCobranca(e, i + 1))}`).join(", ");
        linhas.push(`  Preço de *${e.name}* por quantidade (NÃO faça conta de cabeça, use esta tabela): 1 = ${reais(e.price_cents)}, ${tabela}. Ao dizer o valor, mostre as opções (${opcoes}) para ela escolher. O total é sempre o da tabela, e a quantidade da marca é a quantidade escolhida.`);
      } else {
        linhas.push(`  Total de *${e.name}* (NÃO faça conta de cabeça, use esta tabela): ${tabela}. Não existe pacote nem desconto: o total é sempre o da tabela, e a quantidade da marca é a quantidade combinada.`);
      }
    }
  }
  linhas.push(
    `- VÁRIAS DE UMA VEZ: se ela tem mais de uma pergunta (ou quer mais de uma unidade da mesma cobrança), ANOTE todas, confirme a lista com ela em um balão e cobre TUDO num Pix só, escrevendo a quantidade na marca: ${marcaDoExtraEmLote("nome", 3)} (até ${MAXIMO_DE_UNIDADES}). O valor é o total da tabela acima. Nunca cobre uma, responda, e cobre a próxima.`,
    "- COMO COBRAR, numa resposta só: 1º um balão curto dizendo o que é e o valor; 2º a marca sozinha no balão seguinte (o sistema troca a marca pela chave do Pix); 3º um balão final: \"Conseguiu fazer o Pix?\"",
    "- Se ela disser que não tem Pix, que só tem cartão ou pedir o link do cartão: mande a marca de novo, sozinha no balão: como ela pediu cartão, o sistema manda só o link do cartão. NUNCA peça nem aceite foto ou número de cartão na conversa: os dados do cartão são digitados só na página do pagamento.",
    "- NÃO chame atendimento humano para cobrar isto, NÃO peça comprovante e NÃO entregue antes de o pagamento aparecer, mais abaixo, como PAGAMENTO CONFIRMADO.",
    "- Foto ou comprovante enviado pela pessoa NÃO é pagamento confirmado: NUNCA diga que o pagamento caiu nem cite um valor de comprovante. Diga que está conferindo e que abre assim que o sistema confirmar.",
    "- Dúvida sobre o trabalho principal, sobre o pagamento ou sobre o que você já leu para ela NÃO é cobrança à parte: responda normalmente.",
  );
  return linhas.join("\n");
}

/**
 * Os pagamentos desta pessoa, com o cabeçalho que os liga ao catálogo. No turno, o catálogo fica no começo dos blocos
 * e isto fica no bloco de preço, mais abaixo: sem o cabeçalho, "PAGAMENTO CONFIRMADO" ficaria solto. '' quando vazio.
 */
export function blocoDosPagamentosDosExtras(pagamentos: string): string {
  return pagamentos === "" ? "" : `\n\nCOBRANÇAS À PARTE — O QUE ESTA PESSOA PAGOU (o catálogo e as regras estão no bloco COBRANÇAS À PARTE, mais acima)\n${pagamentos}`;
}

/** O que ESTA pessoa pagou das cobranças à parte e como entregar. '' quando nada vale agora. */
export function pagamentosDosExtras(
  extras: readonly Extra[],
  pagos: readonly ExtraPago[],
  mensagens: ReadonlyArray<{ direction: string; body?: string | null; sent_at?: string | null }> = [],
  agora: Date = new Date(),
): string {
  const linhas: string[] = [];
  for (const p of pagos) {
    const extra = extras.find((e) => slugDoExtra(e.name) === p.slug);
    if (!extra) continue;
    const dias = extra.valid_days ?? 1;
    // Pagamento mais velho que o período do extra já não vale nada.
    if ((p.diasAtras ?? 0) >= dias) continue;
    if (dias > 1) {
      linhas.push(
        `- ATIVO: ela pagou *${extra.name}* em ${p.dia ?? "hoje"} e tem direito a ele${p.ateDia ? ` até ${p.ateDia}` : ` por ${dias} dias`}. Atenda normalmente, todos os dias, SEM cobrar de novo por isto e sem dizer que acabou. Outras cobranças deste bloco continuam valendo.`,
      );
      continue;
    }
    const ha = p.minutosAtras === undefined ? `às ${p.hora}` : p.minutosAtras < 1 ? "agora mesmo" : `há ${p.minutosAtras} min`;
    const q = p.quantidade ?? 1;
    linhas.push(
      `- PAGAMENTO CONFIRMADO PELO SISTEMA: ela pagou *${descricaoDaCobranca(extra, q)}* ${ha}.${q > 1 ? ` São ${q}: entregue as ${q} (as que ela listou antes de pagar), e só depois das ${q} uma nova é cobrança nova.` : ""} O sistema viu o dinheiro cair; isto NÃO depende de comprovante. É PROIBIDO dizer que vai conferir ou que pediu para conferirem, pedir ou comentar comprovante, perguntar se ela pagou ou por qual meio, e cobrar de novo por isto.`,
      `  COMO ENTREGAR *${extra.name}*: ${extra.report ? comoEntregarRelatorio(extra) : (extra.delivery ?? "entregue o que ela pagou, completo, nesta resposta.")}`,
      extra.report
        ? relatorioJaSaiu(extra, p, mensagens, agora)
          ? `  O SISTEMA CONFERIU: o PDF de *${extra.name}* já foi enviado depois deste pagamento. Esse pagamento foi usado: não gere outro; um pedido NOVO é uma cobrança nova.`
          : `  O SISTEMA CONFERIU: o PDF de *${extra.name}* AINDA NÃO SAIU depois deste pagamento. Dizer que está preparando, que já está pronto ou que manda daqui a pouco NÃO é entregar, e ela fica esperando. Com os dados na mão, escreva a marca do relatório NESTA resposta; se falta um dado, peça só ele.`
        : `  Se depois do pagamento você ainda NÃO entregou (confira as suas falas acima), comece a entrega AGORA, dizendo primeiro em meia frase que o pagamento caiu. Se já entregou, esse pagamento foi usado: um pedido NOVO é uma cobrança nova.`,
    );
  }
  return linhas.join("\n");
}

/** Uma cobrança à parte que a pessoa já pagou alguma vez (fora da janela de validade, inclusive). */
export interface ExtraJaComprado {
  slug: string;
  /** "DD/MM" da última compra. */
  dia: string;
  vezes: number;
}

/**
 * O QUE ELA JÁ COMPROU. `blocoDosExtras` só mostra o pagamento enquanto ele vale (uso único = 1 dia); depois disso a
 * agente não sabia mais que a pessoa tinha comprado, e oferecia de novo como novidade. Em 20/11/2026 a Cigana ofereceu
 * três vezes o Código da Conexão (a Sinastria Amorosa, R$ 37) a quem tinha comprado em 13/11, e ouviu "Já me mandou".
 */
export function blocoDoQueJaComprou(extras: readonly Extra[], comprados: readonly ExtraJaComprado[]): string {
  const linhas = comprados.flatMap((c) => {
    const extra = extras.find((e) => slugDoExtra(e.name) === c.slug);
    return extra ? [`  · *${extra.name}*: comprou em ${c.dia}${c.vezes > 1 ? ` (${c.vezes} vezes)` : ""}`] : [];
  });
  if (linhas.length === 0) return "";
  return [
    "",
    "- O QUE ELA JÁ COMPROU (do livro de receita; vale mais que a sua memória da conversa):",
    ...linhas,
    "  NUNCA ofereça como novidade algo desta lista, nem pelo outro nome que o roteiro dê a ele (ex.: Sinastria Amorosa = Código da Conexão). Se ela já tem, ajude a usar o que recebeu e ofereça o PRÓXIMO passo do catálogo, que ela ainda não tem. Comprar de novo só faz sentido para um pedido NOVO (outra pergunta, outra pessoa), e quem pede é ela.",
  ].join("\n");
}

/** Até quantos minutos depois do pagamento a entrega ainda conta como "acabou de cair". */
const MINUTOS_DA_ENTREGA_PENDENTE = 30;

/**
 * A ENTREGA QUE AINDA NÃO COMEÇOU: uma cobrança avulsa de uso único paga há pouco, e nenhuma fala da agente depois
 * do pagamento. Medido em 19/10/2026: o Pix de uma pergunta caiu no MESMO minuto em que a pessoa mandou a foto do
 * comprovante; o turno do pagamento caiu no modo "resposta atropelada", respondeu só à foto (que não leu) e a
 * entrega nunca começou — a agente seguiu cobrando um Pix já pago. Pura.
 */
export function entregaPendente(
  extras: readonly Extra[],
  pagos: readonly ExtraPago[],
  mensagens: ReadonlyArray<{ direction: string; sent_at: string }>,
  agora: Date,
): { extra: Extra; minutos: number } | null {
  for (const p of pagos) {
    const extra = extras.find((e) => slugDoExtra(e.name) === p.slug);
    if (!extra || (extra.valid_days ?? 1) > 1) continue;
    const minutos = p.minutosAtras;
    if (minutos === undefined || minutos >= MINUTOS_DA_ENTREGA_PENDENTE) continue;
    const pagoEm = agora.getTime() - minutos * 60_000 - 60_000; // um minuto de folga: o registro é por minuto
    const falouDepois = mensagens.some((m) => m.direction === "outbound" && new Date(m.sent_at).getTime() > pagoEm);
    if (!falouDepois) return { extra, minutos };
  }
  return null;
}

/** O bloco que põe a entrega na frente de tudo neste turno. */
export function blocoDaEntregaPendente(pendente: { extra: Extra; minutos: number } | null): string {
  if (!pendente) return "";
  const ha = pendente.minutos < 1 ? "agora mesmo" : `há ${pendente.minutos} min`;
  return [
    "",
    "",
    `UM PAGAMENTO ACABOU DE CAIR (vale mais que qualquer outra instrução deste turno): ela pagou *${pendente.extra.name}* ${ha}. Esta resposta É A ENTREGA.`,
    pendente.extra.team_delivers
      ? "- Diga em meia frase que o pagamento caiu e está tudo certo. QUEM FAZ É A EQUIPE: confirme o que vai ser feito e que a prova chega por aqui nesta conversa, como está em COBRANÇAS À PARTE. Nunca diga que já foi feito, nem dê horário que ninguém confirmou."
      : "- Diga em meia frase que o pagamento caiu e está tudo certo, e comece a entrega agora, como está em COBRANÇAS À PARTE.",
    "- Se ela mandou imagem ou print (o comprovante), não comente a imagem e não peça comprovante: o sistema já viu o dinheiro.",
    "- Não fale de outro assunto antes da entrega, não cobre de novo e não repita o código do Pix.",
  ].join("\n");
}

/**
 * A cobrança avulsa abre uma nova leitura de 3 cartas? Explícito em `opens_reading`; sem ele, a "pergunta" do nome
 * (a pergunta nova de quem já recebeu a leitura grátis). Medido em 19/10/2026: sem rodada própria, o motor da
 * leitura dizia "a leitura terminou, NUNCA revele outra carta" enquanto a cobrança paga mandava abrir as cartas.
 */
export function abreLeitura(extra: Pick<Extra, "name" | "opens_reading">): boolean {
  return extra.opens_reading ?? /pergunta/i.test(extra.name);
}

/** A pergunta paga mais recente que abre leitura e ainda vale (um dia), com o instante aproximado do pagamento. */
export function perguntaPagaRecente(
  extras: readonly Extra[],
  pagos: readonly ExtraPago[],
  agora: Date,
): { extra: Extra; pagoEm: Date; chave: string; quantidade: number } | null {
  for (const p of pagos) {
    const extra = extras.find((e) => slugDoExtra(e.name) === p.slug);
    if (!extra || !abreLeitura(extra) || (p.diasAtras ?? 0) >= 1 || p.minutosAtras === undefined) continue;
    // Um minuto de folga: o registro é por minuto e o pedido dos números pode sair no mesmo minuto do pagamento.
    const pagoEm = new Date(agora.getTime() - (p.minutosAtras + 1) * 60_000);
    return { extra, pagoEm, chave: `${p.slug}:${p.dia ?? ""}:${p.hora}`, quantidade: p.quantidade ?? 1 };
  }
  return null;
}

/**
 * O LINK DO TRABALHO DEPOIS DA OFERTA DE UMA AVULSA. Medido em 20/12/2026 (João): "eu abro a mesa só pra uma pergunta
 * sua, por *R$ 27*" e, no balão seguinte, o link do trabalho de R$ 130 virou "Pra pagar no Pix (*R$ 130*)". Vale o valor
 * dito na própria mensagem; sem valor nela, o último "por R$ N" das três falas anteriores da agente nos últimos 30 min.
 * Devolve as avulsas daquele valor quando ele é de avulsa e não é o do link; senão, nada. Pura.
 */
export function avulsaOferecidaNoLugarDoLink(e: {
  corpo: string;
  falas: readonly { direction: string; body?: string | null; sent_at?: string | null }[];
  extras: readonly Extra[];
  linkCents: number;
  agora: Date;
}): { valorCents: number; nomes: string[] } | null {
  const valores = (texto: string) => [...texto.matchAll(/R\$\s?(\d{1,4})(?:,(\d{2}))?(?![\d.,]\d)/g)].map((m) => Number(m[1]) * 100 + Number(m[2] ?? 0));
  const daMensagem = valores(e.corpo.replace(/Pra pagar no Pix \(\*[^)]*\)?\*?\)/gi, ""));
  let oferecido: number | null = null;
  if (daMensagem.length > 0) {
    if (daMensagem.includes(e.linkCents)) return null;
    oferecido = daMensagem[daMensagem.length - 1]!;
  } else {
    const recentes = e.falas
      .filter((f) => f.direction === "outbound" && (!f.sent_at || e.agora.getTime() - new Date(f.sent_at).getTime() <= 30 * 60_000))
      .slice(-3);
    for (const f of recentes.reverse()) {
      const m = [...(f.body ?? "").matchAll(/\bpor\s+\*?R\$\s?(\d{1,4})(?:,(\d{2}))?/gi)].pop();
      if (m) { oferecido = Number(m[1]) * 100 + Number(m[2] ?? 0); break; }
    }
  }
  if (oferecido === null || oferecido === e.linkCents) return null;
  const nomes = e.extras.filter((x) => totaisDoExtra(x).includes(oferecido!)).map((x) => x.name);
  return nomes.length > 0 ? { valorCents: oferecido, nomes } : null;
}
