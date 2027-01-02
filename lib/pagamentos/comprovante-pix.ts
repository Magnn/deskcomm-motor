/**
 * CONFERÊNCIA DO COMPROVANTE PIX — quem paga pela chave da empresa não gera aviso nenhum: o único sinal é a foto.
 *
 * O dono pediu em 01/11/2026 que a agente saiba conferir. Quem decide é este código, nunca o modelo: a imagem vem de quem
 * paga e pode trazer texto escrito para enganar a IA. O modelo de visão só transcreve; a regra lê a transcrição e compara
 * com a cobrança que nós mesmos mandamos na conversa.
 *
 * O que prova que o Pix é nosso, e tudo tem de bater. Qualquer dúvida aqui para e chama a equipe:
 *   • houve cobrança pela chave nesta conversa, e o comprovante tem um valor só;
 *   • o comprovante cita quem recebe (nome ou final da chave);
 *   • tem o ID da transação do Pix (E2E, 32 caracteres), cuja data é posterior à cobrança e recente;
 *   • a data e a hora impressas combinam com a data do ID (o ID vem em UTC, a hora impressa no fuso do banco).
 * O ID já usado, pelo mesmo lead ou por outro, é barrado por quem grava (`comprovante-no-turno.ts`).
 *
 * Provado que é nosso, o VALOR decide só o que liberar, nunca se registra. Pedido do dono em 04/11/2026 ("saiu vendas e a
 * cigana não está registrando"): quem pagou R$ 10 por duas perguntas depois de uma cobrança de R$ 7, ou R$ 67 de entrada,
 * ficava fora do faturamento. Valor que não fecha com nada vira `confere_valor`: entra no faturamento, sem entrega, e a
 * equipe vê o que liberar.
 *
 * ⚠️ NADA aqui vê a conta do banco. Decisão do dono em 01/11/2026: com tudo batendo, vale como pago, entra no faturamento
 * e vai à Meta. Um comprovante falsificado com perfeição passa, e o extrato é a conferência final.
 *
 * Pura.
 */
import { tagDeIdioma } from "@/lib/i18n/datas";
import { cobrancaNoTexto } from "@/lib/pagamentos/como-pagar-pix";
import { slugDoExtra, totaisDoExtra, valorDaCobranca } from "@/lib/preco/extras";
import type { ChavePixDaEmpresa } from "@/lib/preco/chave-pix";
import type { Extra } from "@/lib/preco/tipos";
import { reais } from "@/lib/preco/tipos";
import { valoresDitos } from "@/lib/preco/valor-do-extra";

/** ID de ponta a ponta do Pix: E + ISPB (8) + AAAAMMDDHHMM em UTC (12) + 11 caracteres. */
export const ID_DO_PIX = /\bE[0-9A-Z]{8}(\d{12})[0-9A-Za-z]{11}\b/;
const ID_INTEIRO = /^E[0-9A-Z]{8}(\d{12})[0-9A-Za-z]{11}$/;
/**
 * O ID cortado pela leitura da imagem: o banco (8), a data e a hora (12) e ao menos 4 do resto. Medido em 24/11 e
 * 28/11/2026: dois Pix de R$ 27 da Caixa com 30 caracteres lidos ficaram fora do caixa e da Meta.
 */
const ID_CORTADO = /\bE[0-9A-Z]{8}(\d{12})[0-9A-Za-z]{4,10}\b/;
/**
 * Começo de ID seguido de pedaços que levam dígito, separados por espaço, quebra de linha ou " / ". O primeiro pedaço
 * pode parar no meio da data: o OCR quebra onde a tela quebra ("E1823612020261130 1217s007c9cae53", 30/11/2026; "E182361202 0261223…", 23/12/2026).
 */
const ID_EM_PEDACOS = /\bE[0-9A-Z]{8}\d{1,12}[0-9A-Za-z]*(?:[ \t]*[\n/]?[ \t]*(?=[0-9A-Za-z]*\d)[0-9A-Za-z]+)+/g;

/**
 * O ID do Pix no texto, inteiro ou quebrado em pedaços pela transcrição ("E0036…221281 / 635bc5c11", Caixa, 22/11/2026).
 * Só junta pedaços que têm dígito, e só aceita o resultado com os 32 caracteres exatos: palavra solta ao lado não completa
 * um ID cortado.
 */
export function idDoPix(texto: string): RegExpMatchArray | null {
  const inteiro = texto.match(ID_DO_PIX);
  if (inteiro) return inteiro;
  for (const pedacos of texto.matchAll(ID_EM_PEDACOS)) {
    const achado = pedacos[0].replace(/[^0-9A-Za-z]/g, "").match(ID_INTEIRO);
    if (achado) return achado;
  }
  // O último pedaço pode ser só letras ("E31872495202611301231 FwicdgWwUyl", C6 pelo OCR, 30/11/2026): junta pedaço a
  // pedaço e para no primeiro que fecha os 32 exatos, então a palavra seguinte ("Chave") nunca entra.
  for (const inicio of texto.matchAll(/\bE[0-9A-Z]{8}\d{4,12}[0-9A-Za-z]*/g)) {
    let junto = inicio[0];
    for (const pedaco of texto.slice((inicio.index ?? 0) + inicio[0].length).split(/\s*\/\s*|\s+/).slice(1, 4)) {
      if (!/^[0-9A-Za-z]+$/.test(pedaco)) break;
      junto += pedaco;
      const achado = junto.match(ID_INTEIRO);
      if (achado) return achado;
      if (junto.length >= 32) break;
    }
  }
  return null;
}
const FALA_DE_COMPROVANTE = /comprovante|pix (?:enviado|realizado|efetuado|feito)|transfer[êe]ncia (?:realizada|efetuada|enviada)|id da transa|autentica[çc][ãa]o/i;

/** Quanto tempo depois da cobrança um comprovante ainda vale. */
export const VALIDADE_DA_COBRANCA_MS = 72 * 60 * 60 * 1000;
/** Folga para relógio de banco: o pagamento pode constar minutos antes da nossa mensagem ser gravada. */
const FOLGA_MS = 10 * 60 * 1000;
/** O ID vem em UTC e a hora impressa no fuso do banco: no Brasil, de 2 a 5 horas atrás. */
const MAIOR_FUSO_MS = 5 * 60 * 60 * 1000;
/** Comprovante sem ID: a hora impressa é lida como de Brasília (UTC−3). */
const BRASILIA_MS = 3 * 60 * 60 * 1000;
const MESES: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

export interface FalaDaConversa {
  direction: "inbound" | "outbound";
  body: string;
  sent_at: string;
  type?: string;
}

export interface CobrancaEnviada {
  valorCents: number;
  quantidade: number;
  nome: string | null;
  enviadaEm: Date;
}

/**
 * O dia da data por extenso como a leitura da imagem o entrega. Ela troca dígito por letra parecida: em 05/12/2026 o
 * "05 DEZ 2026" do Nubank virou "0S DEZ 2026", a data ficou ilegível e um Pix de R$ 30 verdadeiro ficou fora do
 * faturamento. O padrão exige um dígito de verdade ao lado da letra, então palavra solta não vira dia.
 */
const diaLido = (s: string): number => Number(s.replace(/o/g, "0").replace(/s/g, "5").replace(/[il]/g, "1"));

/** A data e a hora impressas, lidas como se fossem UTC: "01/11/2026 às 12:10" ou "01 NOV 2026 - 12:10:05". */
export function dataImpressa(texto: string): Date | null {
  // Até 30 sinais sem número entre data e hora: a transcrição põe "Data: … / - **Hora:** …" em linhas separadas
  // (Banrisul, 22/11/2026). Sem dígito no meio, não há outra hora para pegar no lugar.
  // A hora é "20:44" ou, no PicPay, "204459" sem dois-pontos (venda de R$ 130 parada em 24/11/2026). A compacta só com os 6
  // dígitos HHMMSS: valor solto ao lado não vira hora, e a hora ainda é conferida contra o ID da transação.
  const numerica = texto.match(/\b(\d{2})\/(\d{2})\/(\d{4})\D{1,30}(?:(\d{2})[:h](\d{2})|(\d{2})(\d{2})\d{2}(?!\d))/);
  if (numerica) return emUtc(Number(numerica[3]), Number(numerica[2]), Number(numerica[1]), numerica[4] ?? numerica[6], numerica[5] ?? numerica[7]);
  // "1 de novembro de 2026", "01 NOV 2026" e o "22/novembro/2026" do Mercado Pago (4 vendas paradas em 22/11/2026).
  const escrita = semAcento(texto).match(
    /\b(\d[\dosil]?|[osil]\d)(?:\s+(?:de\s+)?|\/)(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?(?:\s+(?:de\s+)?|\/)(\d{4})\D{1,30}(?:(\d{2})[:h](\d{2})|(\d{2})(\d{2})\d{2}(?!\d))/,
  );
  if (escrita) return emUtc(Number(escrita[3]), MESES[escrita[2]!]!, diaLido(escrita[1]!), escrita[4] ?? escrita[6], escrita[5] ?? escrita[7]);
  return null;
}

/**
 * Todas as datas e horas impressas, na ordem do texto. O Bradesco imprime no alto a hora em que o comprovante foi GERADO
 * e só embaixo a "Data do débito": em 04/12/2026 um Pix de R$ 60 pago às 13:08 e enviado às 18:28 foi comparado com a
 * hora errada e ficou fora do faturamento.
 */
export function datasImpressas(texto: string): Date[] {
  const out: Date[] = [];
  for (const n of texto.matchAll(/\b(\d{2})\/(\d{2})\/(\d{4})\D{1,30}(?:(\d{2})[:h](\d{2})|(\d{2})(\d{2})\d{2}(?!\d))/g)) {
    const d = emUtc(Number(n[3]), Number(n[2]), Number(n[1]), n[4] ?? n[6], n[5] ?? n[7]);
    if (d) out.push(d);
  }
  for (const n of semAcento(texto).matchAll(
    /\b(\d[\dosil]?|[osil]\d)(?:\s+(?:de\s+)?|\/)(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?(?:\s+(?:de\s+)?|\/)(\d{4})\D{1,30}(?:(\d{2})[:h](\d{2})|(\d{2})(\d{2})\d{2}(?!\d))/g,
  )) {
    const d = emUtc(Number(n[3]), MESES[n[2]!]!, diaLido(n[1]!), n[4] ?? n[6], n[5] ?? n[7]);
    if (d) out.push(d);
  }
  return out;
}

function emUtc(ano: number, mes: number, dia: number, hora: string | undefined, minuto: string | undefined): Date | null {
  const h = Number(hora);
  const m = Number(minuto);
  if (!(h < 24 && m < 60)) return null;
  return new Date(Date.UTC(ano, mes - 1, dia, h, m));
}

export type Conferencia =
  | { tipo: "nenhum" }
  | { tipo: "nao_confere"; motivo: string; outroRecebedor?: true }
  | { tipo: "confere_extra"; extra: Extra; quantidade: number; valorCents: number; idDoPix: string; pagoEm: Date }
  | { tipo: "confere_principal"; valorCents: number; idDoPix: string; pagoEm: Date }
  | { tipo: "confere_produto"; produto: string; valorCents: number; idDoPix: string; pagoEm: Date }
  /** O Pix é nosso, mas o valor não fecha com um produto só: registra o dinheiro, e a equipe vê o que liberar. */
  | { tipo: "confere_valor"; valorCents: number; idDoPix: string; pagoEm: Date }
  /** Pix do restante, sem cobrança nesta conversa: a pessoa paga o que falta quando pode (Raimunda, 09/12/2026). */
  | { tipo: "confere_restante"; valorCents: number; idDoPix: string; pagoEm: Date };

const semAcento = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O que o sistema leu da mídia, sem a legenda: legenda é texto digitado por quem pagou. */
export function textoDaMidia(corpo: string): string {
  // `frameMediaBody` sempre põe a marca no começo de uma linha; a legenda chega sem ela (`corpoDaMensagem`).
  const marca = "\nConteúdo: ";
  const i = corpo.indexOf(marca);
  return i < 0 ? "" : corpo.slice(i + marca.length);
}

/** A leitura da imagem nega: "não se trata de um comprovante de pagamento" (selfie, bom dia — 17/12/2026: 8 avisos falsos na Central),
 * "não há comprovante", "sem comprovante" (flores, 19/12/2026). */
const COMPROVANTE_NEGADO = /\bn[ãa]o\s+(?:se\s+trata\s+de|[ée]|parece\s+(?:ser\s+)?)\s*(?:um|uma|o|a)?\s*comprovante|sem\s+rela[çc][ãa]o\s+com\s+comprovante|\bn[ãa]o\s+h[áa]\s+(?:nenhum\s+)?comprovante|\b(?:sem|nenhum)\s+(?:nenhum\s+)?(?:texto\s+ou\s+)?comprovante/i;
export const pareceComprovante = (texto: string): boolean =>
  idDoPix(texto) !== null || (FALA_DE_COMPROVANTE.test(texto) && !COMPROVANTE_NEGADO.test(texto));

/** A data embutida no ID do Pix, ou `null` se ela não é uma data de verdade. */
function dataDoId(digitos: string): Date | null {
  const [a, me, d, h, mi] = [digitos.slice(0, 4), digitos.slice(4, 6), digitos.slice(6, 8), digitos.slice(8, 10), digitos.slice(10, 12)].map(Number) as [number, number, number, number, number];
  const data = new Date(Date.UTC(a, me - 1, d, h, mi));
  return data.getUTCMonth() === me - 1 && data.getUTCDate() === d && data.getUTCHours() === h ? data : null;
}

/** Cita quem recebe: primeiro e último nome, ou os 8 últimos dígitos da chave (bancos mascaram o resto). */
function citaQuemRecebe(texto: string, chave: ChavePixDaEmpresa): boolean {
  const normalizado = semAcento(texto);
  const nomes = semAcento(chave.holder).split(/\s+/).filter(Boolean);
  if (nomes.length >= 2 && normalizado.includes(nomes[0]!) && normalizado.includes(nomes[nomes.length - 1]!)) return true;
  // O banco abrevia a razão social: "Arcanum I D LTDA" (Dock, 18/12/2026 — R$ 67 da Sinastria ficou sem registro). O
  // primeiro nome por extenso e cada um dos seguintes por extenso OU pela inicial, na ordem. As iniciais
  // podem vir juntas: "Arcanum ID Ltda" (19/12/2026 — R$ 65 da Carmen ficou com a equipe).
  if (nomes.length >= 2) {
    const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // O "I" sozinho sai da leitura da foto como barra, "l" ou "1": "ARCANUM | D LTDA" (26/12/2026, Sicoob — R$ 50 da
    // Leitura Completa ficou em dúvida).
    const inicial = (n: string) => (n[0] === "i" ? "[i|l1]" : escapar(n[0]!));
    const resto = nomes.slice(1).map((n) => `(?:${escapar(n)}|${inicial(n)}\\.?)`).join("\\s*");
    if (new RegExp(`\\b${escapar(nomes[0]!)}\\s+${resto}(?![a-z])`).test(normalizado)) return true;
  }
  const digitos = chave.key.replace(/\D/g, "");
  // Resto do nome ilegível: o primeiro nome, o ID inteiro do Pix e o pedaço visível do CNPJ que o banco mascarou
  // ("***.917.956/0001-**"), com 7 dígitos ou mais, têm de bater juntos.
  if (digitos.length === 14 && new RegExp(`\\b${nomes[0]!.replace(/[^a-z0-9]/g, "")}\\b`).test(normalizado) && idDoPix(texto) !== null) {
    const pedacos = [...texto.matchAll(/\d[\d. ]*\/\d{4}/g)].map((m) => m[0].replace(/\D/g, ""));
    if (pedacos.some((p) => p.length >= 7 && digitos.includes(p))) return true;
  }
  return digitos.length >= 8 && texto.replace(/\D/g, "").includes(digitos.slice(-8));
}

/**
 * O comprovante mostra quem recebeu, e não é a empresa: nenhuma das chaves dela, nem os meios por onde ela cobra por link
 * (Stripe, com o CNPJ que sai no boleto, e Cakto). 25/12/2026: R$ 47 pagos à loja de outra pessoa que usa o nome da casa
 * viraram "a equipe está conferindo" por 14 horas. Nome parecido com o da empresa (leitura torta) não conta como outro.
 */
export function pagouParaOutro(texto: string, chaves: readonly ChavePixDaEmpresa[]): boolean {
  if (chaves.length === 0 || !pareceComprovante(texto)) return false;
  const t = semAcento(texto);
  if (!/recebedor|quem (?:recebeu|vai receber)|favorecido|beneficiari|\bdestino\b/.test(t)) return false;
  if (/nao (?:consta|informad|identificad|visivel|aparece)/.test(t)) return false;
  if (/stripe|cakto|acassia/.test(t) || texto.replace(/\D/g, "").includes("22121209")) return false;
  return !chaves.some((c) => citaQuemRecebe(texto, c) || t.includes(semAcento(c.holder).trim().slice(0, 5)));
}

/** A fala traz a chave da empresa: os 8 últimos dígitos (celular, CPF, CNPJ) ou a chave inteira (e-mail, aleatória). */
function citaAChave(texto: string, chave: ChavePixDaEmpresa): boolean {
  const digitos = chave.key.replace(/\D/g, "");
  // CNPJ/CPF trazem "/" e ".": a agente manda a chave só com os dígitos pra copiar (17/12/2026: Pix de R$ 27 caiu em dúvida).
  if (/^[+\d\s()./-]+$/.test(chave.key) && digitos.length >= 8) return texto.replace(/[\s()./-]/g, "").includes(digitos.slice(-8));
  return chave.key.trim() !== "" && texto.toLowerCase().includes(chave.key.trim().toLowerCase());
}

/**
 * As cobranças pela chave que nós mandamos nesta conversa, da mais nova para a mais velha. Vale o balão padrão e, com a
 * `chave`, a fala em que a agente escreveu a chave por conta própria ("A chave do Pix de R$ 50 é 6999…", 23/11/2026: o
 * comprovante certo de R$ 50 caiu em "não há cobrança" e a venda não entrou). Nessa fala o valor só conta se for um só;
 * senão fica 0 e quem decide o que liberar é o resto da conferência (entrada combinada, preço do principal).
 */
export function cobrancasEnviadas(mensagens: readonly FalaDaConversa[], chave?: ChavePixDaEmpresa): CobrancaEnviada[] {
  const achadas: CobrancaEnviada[] = [];
  for (const m of mensagens) {
    if (m.direction !== "outbound") continue;
    const corpo = m.body ?? "";
    const c = cobrancaNoTexto(corpo);
    if (c) achadas.push({ ...c, enviadaEm: new Date(m.sent_at) });
    else if (chave && citaAChave(corpo, chave)) {
      const valores = [...new Set(valoresDitos(corpo))];
      achadas.push({ valorCents: valores.length === 1 ? valores[0]! : 0, quantidade: 1, nome: null, enviadaEm: new Date(m.sent_at) });
    }
  }
  return achadas.sort((a, b) => b.enviadaEm.getTime() - a.enviadaEm.getTime());
}

/**
 * As entradas que a agente fechou na conversa ("você entra com R$ 30 agora"). O restante não entra aqui: ele não inicia
 * entrega e segue para a equipe conferir.
 */
export function entradasCombinadas(mensagens: readonly FalaDaConversa[]): number[] {
  return mensagens.flatMap((m) =>
    m.direction === "outbound"
      ? [...(m.body ?? "").matchAll(/\bentra(?:r)?\s+com\s+\*?R\$\s?\d[\d.,]*/gi)].flatMap((a) => valoresDitos(a[0]))
      : [],
  );
}

/** Qual cobrança avulsa é esta: pelo nome, quando a cobrança o traz; senão, a única com aquele preço unitário. */
function extraDaCobranca(cobranca: CobrancaEnviada, extras: readonly Extra[]): Extra | null {
  if (cobranca.nome !== null) {
    const nome = slugDoExtra(cobranca.nome);
    return extras.find((e) => slugDoExtra(e.name) === nome && totaisDoExtra(e).includes(cobranca.valorCents)) ?? null;
  }
  const mesmas = extras.filter((e) => e.price_cents === cobranca.valorCents);
  return mesmas.length === 1 ? mesmas[0]! : null;
}

/** Letras que a leitura da imagem põe no lugar de dígitos ("R$15T00" = R$ 157,00, Ailos, 03/12/2026). */
const DIGITO_TROCADO: Record<string, string> = { T: "7", O: "0", o: "0", D: "0", Q: "0", l: "1", I: "1", i: "1", S: "5", s: "5", B: "8", Z: "2", z: "2", g: "9", G: "6" };

/** Os valores que este comprovante pode ter: as cobranças, o principal, os outros produtos, as entradas e trabalho + avulsa. */
export function valoresEsperados(
  cobrancas: readonly { valorCents: number }[],
  extras: readonly Extra[],
  principal: readonly number[],
  outros: ReadonlyArray<{ valor_cents: number }>,
  entradas: readonly number[],
): Set<number> {
  const avulsas = extras.flatMap((x) => totaisDoExtra(x));
  return new Set([
    ...cobrancas.map((c) => c.valorCents),
    ...avulsas,
    ...principal,
    ...outros.map((o) => o.valor_cents),
    ...entradas,
    // "Pode fazer um Pix só, 130 com os 27?" — a agente junta o trabalho e uma avulsa num Pix (Roseli, 03/12/2026).
    ...principal.flatMap((p) => avulsas.map((a) => p + a)),
  ]);
}

/**
 * O VALOR do comprovante. Número colado em letra é leitura ruim, não valor: "R$15T00" virava R$ 15, a agente disse à
 * cliente que o Pix veio a menos e a venda de R$ 157 entrou como R$ 15 (03/12/2026). Esse número só vale consertado
 * (letra trocada por dígito; sem vírgula, os dois últimos são centavos) e só se der um valor esperado nesta conversa;
 * senão não há valor lido, e a conferência para e chama a equipe. Pura.
 */
export function valoresDoComprovante(texto: string, esperados: ReadonlySet<number>): number[] {
  const valores: number[] = [];
  for (const m of texto.matchAll(/R\$\s*(\d[0-9A-Za-z.,]*)/g)) {
    const bruto = m[1]!.replace(/[.,]+$/, "");
    if (!/[A-Za-z]/.test(bruto)) {
      // A leitura perdeu a vírgula: "R$ 2700" num comprovante de R$ 27,00 (19/12/2026 — R$ 2.700 entrou no faturamento e
      // a agente disse à cliente que o valor era "bem maior"). Só número inteiro, sem separador: vale o centavo quando é
      // ele o esperado e o valor em reais não é.
      const lidos = valoresDitos(`R$ ${bruto}`);
      const centavos = /^\d{3,7}$/.test(bruto) ? Number(bruto) : null;
      if (centavos !== null && !lidos.some((v) => esperados.has(v)) && esperados.has(centavos)) valores.push(centavos);
      else valores.push(...lidos);
      continue;
    }
    const consertado = [...bruto].map((c) => DIGITO_TROCADO[c] ?? c).join("");
    if (/[A-Za-z]/.test(consertado)) continue;
    const candidatos = /[.,]/.test(consertado) ? valoresDitos(`R$ ${consertado}`) : [Number(consertado), Math.round(Number(consertado) * 100)];
    const certo = candidatos.find((v) => esperados.has(v));
    if (certo !== undefined) valores.push(certo);
  }
  for (const m of texto.matchAll(/\b(\d+(?:,\d{1,2})?)\s*reais\b/gi)) valores.push(...valoresDitos(`${m[1]} reais`));
  return valores.filter((v) => Number.isFinite(v) && v > 0);
}

/**
 * Os pagamentos que este comprovante pode ser: cada valor lido com cada hora lida (a do ID, em UTC, e as impressas, de
 * Brasília). Não confirma nada: serve para procurar uma venda que já está no faturamento, e é ela que confirma.
 * `pagoEm: null` = o print diz que foi para a Stripe e não traz a hora ("Pix enviado com sucesso. Para Stripe Brasil…",
 * 24/12/2026).
 */
export function pagamentosPossiveis(texto: string): Array<{ valorCents: number; pagoEm: Date | null }> {
  if (!pareceComprovante(texto)) return [];
  const id = (idDoPix(texto) ?? texto.match(ID_CORTADO))?.[1];
  const horas = [id ? dataDoId(id) : null, ...datasImpressas(texto).map((d) => new Date(d.getTime() + BRASILIA_MS))];
  const instantes: Array<number | null> = [...new Set(horas.flatMap((h) => (h ? [h.getTime()] : [])))];
  if (instantes.length === 0 && /stripe/i.test(texto)) instantes.push(null);
  return [...new Set(valoresDoComprovante(texto, new Set()))].flatMap((valorCents) => instantes.map((t) => ({ valorCents, pagoEm: t === null ? null : new Date(t) })));
}

export function conferirComprovante(e: {
  texto: string;
  chave: ChavePixDaEmpresa;
  cobrancas: readonly CobrancaEnviada[];
  extras: readonly Extra[];
  /** Valores do produto principal: mesmo valor de uma avulsa fica com a pessoa, que sabe qual foi. */
  valoresDoPrincipal: readonly number[];
  /**
   * Os produtos de preço fechado que não são o principal nem cobrança avulsa: pós-venda e catálogo. Medido em 01/11/2026: a
   * Oração dos Sonhos (R$ 35, pós-venda) foi paga, a agente entregou, e a venda não entrou no faturamento.
   */
  outrosProdutos?: ReadonlyArray<{ produto: string; valor_cents: number }>;
  /** `entradasCombinadas` e a entrada do turno: a entrada tem o valor que ela disse, que pode não existir em tabela nenhuma. */
  entradas?: readonly number[];
  /**
   * O restante em aberto de quem já pagou a entrada. Sem cobrança na conversa, o Pix de até esse valor entra como
   * pagamento do restante — só com o ID do Pix legível, que traz a data e só vale uma vez.
   */
  restanteCents?: number | null;
  agora: Date;
}): Conferencia {
  if (e.texto.trim() === "" || !pareceComprovante(e.texto)) return { tipo: "nenhum" };
  const restante = e.cobrancas.length === 0 && (e.restanteCents ?? 0) > 0 ? e.restanteCents! : null;
  if (e.cobrancas.length === 0 && restante === null) return { tipo: "nao_confere", motivo: "não há cobrança pela chave nesta conversa" };
  if (restante !== null) return conferirRestante(e.texto, e.chave, restante, e.agora);
  const esperados = valoresEsperados(e.cobrancas, e.extras, e.valoresDoPrincipal, e.outrosProdutos ?? [], e.entradas ?? []);
  const valores = [...new Set(valoresDoComprovante(e.texto, esperados))];
  if (valores.length > 1) return { tipo: "nao_confere", motivo: "o comprovante mostra mais de um valor" };
  if (valores.length === 0) {
    // Sem valor e sem ID não é comprovante: a descrição de uma foto comum diz "não se trata de um comprovante" (04/11/2026).
    return ID_DO_PIX.test(e.texto) ? { tipo: "nao_confere", motivo: "não dá para ler o valor do comprovante" } : { tipo: "nenhum" };
  }
  const valor = valores[0]!;
  if (!citaQuemRecebe(e.texto, e.chave)) return { tipo: "nao_confere", motivo: `não aparece ${e.chave.holder} como quem recebeu` };
  const id = idDoPix(e.texto);
  const impressa = dataImpressa(e.texto);
  let pagoEm: Date | null;
  let idDoPagamento: string;
  if (id) {
    pagoEm = dataDoId(id[1]!);
    if (pagoEm === null) return { tipo: "nao_confere", motivo: "o ID da transação não é válido" };
    // Banco que grava o ID na hora de Brasília, e não em UTC (Agibank, 30/11/2026: R$ 130 das 06:21 com ID "…202611300620…"
    // ficou 3 h antes da cobrança e foi para a equipe). O ID igual à hora impressa denuncia: vale a impressa, como de Brasília.
    if (impressa !== null && Math.abs(pagoEm.getTime() - impressa.getTime()) <= FOLGA_MS) pagoEm = new Date(impressa.getTime() + BRASILIA_MS);
    idDoPagamento = id[0];
  } else {
    // Banco que não imprime o ID do Pix (Banco do Brasil, "Deb Pix Chave", 26/11/2026: R$ 130 verdadeiro foi para a
    // equipe e a venda não entrou). Vale a hora impressa, lida como de Brasília, e a chave de uso nasce da data e do
    // valor: o mesmo print mandado de novo, ou por outro contato, é recusado como já usado.
    // O banco imprime o ID e a leitura o cortou: o pedaço lido ainda traz a data e a hora do Pix e é a chave de uso
    // (o mesmo print de novo é recusado). Como no comprovante sem ID, o valor tem de ser o de uma cobrança desta conversa.
    const cortado = e.texto.match(ID_CORTADO);
    const dataDoCortado = cortado ? dataDoId(cortado[1]!) : null;
    if (cortado && dataDoCortado) {
      pagoEm = dataDoCortado;
      idDoPagamento = `cortado-${cortado[0]}`;
    } else {
      // ID ilegível (a leitura comeu um zero do Banco do Brasil, 28/11/2026: "E0000000" virou "E000000"): vale a hora
      // impressa, como no banco que não imprime o ID. Sem ela, a dúvida continua.
      if (impressa === null) {
        return /\bid\b.{0,20}transa|\bE\d{20,}/i.test(e.texto)
          ? { tipo: "nao_confere", motivo: "não dá para ler o ID da transação do Pix (começa com E, 32 caracteres)" }
          : { tipo: "nao_confere", motivo: "não dá para ler o ID da transação nem a data e a hora do pagamento" };
      }
      pagoEm = new Date(impressa.getTime() + BRASILIA_MS);
      const doc = /n[º°o.]*\s*(?:do\s+)?doc(?:umento)?\D{0,3}(\d{4,})/i.exec(e.texto)?.[1];
      idDoPagamento = `sem-id-${impressa.toISOString().slice(0, 16).replace(/\D/g, "")}-${valor}${doc ? `-${doc}` : ""}`;
    }
  }
  const instante = pagoEm.getTime();
  const depoisDa = (c: CobrancaEnviada) => instante >= c.enviadaEm.getTime() - FOLGA_MS && instante <= c.enviadaEm.getTime() + VALIDADE_DA_COBRANCA_MS;
  // A cobrança do mesmo valor, quando há; senão basta uma cobrança pela chave que o pagamento veio depois.
  const cobranca = e.cobrancas.find((c) => c.valorCents === valor && depoisDa(c)) ?? null;
  if ((cobranca === null && !e.cobrancas.some(depoisDa)) || instante > e.agora.getTime() + FOLGA_MS) {
    return { tipo: "nao_confere", motivo: "a data do pagamento não combina com a data da cobrança" };
  }
  if (id) {
    // Data impressa ilegível não é sinal contra: o ID já traz a data e a hora do Pix, e o ID só vale uma vez. Cada letra
    // nova que a leitura punha no dia ("0S", "OS5", 05/12/2026) deixava um Pix verdadeiro fora do faturamento. Lida, a
    // data impressa ainda tem de combinar com o ID.
    const datas = datasImpressas(e.texto);
    const cabeNoId = (d: Date) => instante - d.getTime() >= -FOLGA_MS && instante - d.getTime() <= MAIOR_FUSO_MS + FOLGA_MS;
    if (datas.length > 0 && !datas.some(cabeNoId)) {
      return { tipo: "nao_confere", motivo: "a hora impressa não combina com o ID da transação" };
    }
  } else if (cobranca === null && !e.entradas?.includes(valor)) {
    // Sem ID, o valor tem de ser o de uma cobrança ou entrada desta conversa.
    return { tipo: "nao_confere", motivo: "sem ID do Pix, o valor não é o de uma cobrança desta conversa" };
  }
  // Daqui em diante o Pix é nosso: o valor só decide o que liberar.
  const pago = { valorCents: valor, idDoPix: idDoPagamento, pagoEm };
  const soODinheiro: Conferencia = { tipo: "confere_valor", ...pago };
  // A cobrança diz o nome do produto: vale ele, mesmo que o trabalho ou outra avulsa tenham o mesmo valor.
  const nomeada = cobranca !== null && cobranca.nome !== null ? extraDaCobranca(cobranca, e.extras) : null;
  if (cobranca !== null && nomeada !== null && valorDaCobranca(nomeada, cobranca.quantidade) === valor) {
    return { tipo: "confere_extra", extra: nomeada, quantidade: cobranca.quantidade, ...pago };
  }
  if (e.entradas?.includes(valor)) return { tipo: "confere_principal", ...pago };
  if (e.valoresDoPrincipal.includes(valor)) {
    // Mesmo valor de uma avulsa (Acompanhamento e trabalho, ambos R$ 60): só a pessoa sabe qual foi.
    const semNome: CobrancaEnviada = cobranca ?? { valorCents: valor, quantidade: 1, nome: null, enviadaEm: pagoEm };
    return extraDaCobranca(semNome, e.extras) !== null ? soODinheiro : { tipo: "confere_principal", ...pago };
  }
  if (cobranca !== null) {
    const extra = extraDaCobranca(cobranca, e.extras);
    if (extra !== null && valorDaCobranca(extra, cobranca.quantidade) === valor) {
      return { tipo: "confere_extra", extra, quantidade: cobranca.quantidade, ...pago };
    }
  }
  // Outro total de uma avulsa já cobrada aqui: a cobrança foi de uma pergunta (R$ 7) e ela pagou duas (R$ 10).
  const cobradas = e.extras.filter((x) => totaisDoExtra(x).includes(valor) && e.cobrancas.some((c) => extraDaCobranca(c, e.extras) === x));
  if (cobradas.length === 1) {
    const extra = cobradas[0]!;
    return { tipo: "confere_extra", extra, quantidade: totaisDoExtra(extra).indexOf(valor) + 1, ...pago };
  }
  const mesmos = (e.outrosProdutos ?? []).filter((p) => p.valor_cents === valor);
  // Dois produtos no mesmo valor: só a pessoa sabe qual foi.
  if (mesmos.length === 1 && cobradas.length === 0) return { tipo: "confere_produto", produto: mesmos[0]!.produto, ...pago };
  // Entrada, restante, valor combinado ou valor que não fecha com nada: o dinheiro entrou, a equipe vê o que liberar.
  return soODinheiro;
}

/** Até quantos dias antes o Pix do restante ainda vale: comprovante velho de outra compra não paga o restante de hoje. */
const JANELA_DO_RESTANTE_MS = 7 * 24 * 60 * 60 * 1000;

/** O Pix do restante: nosso, com ID legível, recente e de até o que falta. O que passar disso fica com a equipe. */
function conferirRestante(texto: string, chave: ChavePixDaEmpresa, restanteCents: number, agora: Date): Conferencia {
  const valores = [...new Set(valoresDoComprovante(texto, new Set([restanteCents])))];
  if (valores.length > 1) return { tipo: "nao_confere", motivo: "o comprovante mostra mais de um valor" };
  if (valores.length === 0) {
    return ID_DO_PIX.test(texto) ? { tipo: "nao_confere", motivo: "não dá para ler o valor do comprovante" } : { tipo: "nenhum" };
  }
  const valor = valores[0]!;
  if (!citaQuemRecebe(texto, chave)) return { tipo: "nao_confere", motivo: `não aparece ${chave.holder} como quem recebeu` };
  const id = idDoPix(texto);
  if (!id) return { tipo: "nao_confere", motivo: "Pix do restante sem o ID da transação legível: a equipe confere" };
  let pagoEm = dataDoId(id[1]!);
  if (pagoEm === null) return { tipo: "nao_confere", motivo: "o ID da transação não é válido" };
  const impressa = dataImpressa(texto);
  if (impressa !== null && Math.abs(pagoEm.getTime() - impressa.getTime()) <= FOLGA_MS) pagoEm = new Date(impressa.getTime() + BRASILIA_MS);
  const instante = pagoEm.getTime();
  if (instante > agora.getTime() + FOLGA_MS || instante < agora.getTime() - JANELA_DO_RESTANTE_MS) {
    return { tipo: "nao_confere", motivo: "a data do Pix não é recente" };
  }
  if (valor > restanteCents) return { tipo: "nao_confere", motivo: "o Pix passa do restante em aberto" };
  return { tipo: "confere_restante", valorCents: valor, idDoPix: id[0], pagoEm };
}

/** Qual produto principal a conversa estava vendendo: o último citado pelo nome nas nossas falas. */
export function produtoCitado(mensagens: readonly FalaDaConversa[], nomes: readonly string[]): string | null {
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    const m = mensagens[i]!;
    if (m.direction !== "outbound") continue;
    const corpo = semAcento(m.body ?? "");
    const achado = nomes.find((n) => n.trim() !== "" && corpo.includes(semAcento(n)));
    if (achado) return achado;
  }
  return null;
}

// "o comprovante confere com o que a gente combinou": dito sem registro em 22/11/2026, e a venda não entrou. "a equipe
// confere" não conta.
const DIZ_QUE_CAIU = /\b(?:caiu|confirmad[oa]s?|certinho|tudo\s+certo|entrou|aprovad[oa]|pagamento\s+(?:ok|feito)|confere\s+com|bateu|(?:est[áa]|foi)\s+conferid[oa])\b/i;

/**
 * Com o comprovante em dúvida, o balão que diz que caiu é recusado. Em 06/11/2026 o comprovante de R$ 130 veio sem o ID
 * da transação, o sistema não registrou, e a agente respondeu "Está certinho" e começou a entrega sem chamar a equipe.
 */
export function confirmaPagamentoEmDuvida(corpo: string, emDuvida: boolean): string | null {
  // "ainda não caiu" / "não está confirmado" é o que ela deve dizer: a negação sai antes do teste.
  const semNegacao = corpo.replace(/\bn[ãa]o\s+(?:\S+\s+){0,3}\S+/gi, "");
  if (!emDuvida || !DIZ_QUE_CAIU.test(semNegacao)) return null;
  return [
    "Envio recusado: o comprovante deste turno NÃO foi conferido, então não diga que caiu, que está certo ou que o trabalho está confirmado, e não comece a entrega.",
    'Diga em um balão que recebeu o comprovante e que a equipe vai conferir, e chame o atendimento humano agora com o motivo "Pix pela chave: conferir o comprovante".',
  ].join(" ");
}

const FALA_DE_PAGAMENTO = /\b(?:comprovante|pix|pagamento|pago|paga|valor|dinheiro|transfer[êe]ncia|entrada|R\$)/i;

/**
 * A trava das RODADAS SEGUINTES ao comprovante não conferido: só a frase que confirma o PAGAMENTO. Medido em 10/11/2026:
 * com a trava larga, "entendi certinho" e "o seu nome entrou no altar" eram recusados em toda rodada até alguém registrar
 * o pagamento, e a conversa ficou sem resposta. "caiu" sozinho conta; as outras palavras só ao lado de fala de pagamento.
 */
export function confirmaPagamentoSemRegistro(corpo: string, semRegistro: boolean): string | null {
  if (!semRegistro) return null;
  const semNegacao = corpo.replace(/\bn[ãa]o\s+(?:\S+\s+){0,3}\S+/gi, "");
  const confirma = semNegacao
    .split(/(?<=[.!?\n])\s+/)
    .some((frase) => /\bcaiu\b/i.test(frase) || (DIZ_QUE_CAIU.test(frase) && FALA_DE_PAGAMENTO.test(frase)));
  if (!confirma) return null;
  return [
    "Envio recusado: o pagamento desta conversa ainda NÃO foi registrado, então não diga que caiu, que o pagamento está certo ou confirmado.",
    "Se ela perguntar do pagamento, diga que o comprovante está com a equipe para conferir. Fora isso, siga o atendimento normalmente.",
  ].join(" ");
}

/** Fala da agente que cobra: Pix copia-e-cola, instrução de pagar pela chave, link do cartão. */
const COBRANCA_ENVIADA = /(^|\s)000201|pra pagar no pix|pagar com chave|buy\.stripe\.com\//i;

/**
 * Comprovante que NINGUÉM confirmou: depois da última cobrança a pessoa mandou imagem ou documento, e nenhum pagamento
 * foi registrado desde a cobrança. A trava de `confirmaPagamentoEmDuvida` só via o comprovante da rodada; em 09/11/2026
 * o comprovante da entrada não foi confirmado, e duas horas depois, a "deu certo?", a agente disse "caiu certinho" e
 * começou a entrega com o pagamento fora do registro (e fora da Meta).
 */
export function comprovanteSemRegistro(
  mensagens: readonly { direction: string; body?: string | null; sent_at: string; type?: string }[],
  ultimoPagamentoEm: Date | null,
): boolean {
  let cobranca = -1;
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    const m = mensagens[i]!;
    if (m.direction === "outbound" && COBRANCA_ENVIADA.test(m.body ?? "")) {
      cobranca = i;
      break;
    }
  }
  if (cobranca === -1) return false;
  const cobrouEm = Date.parse(mensagens[cobranca]!.sent_at);
  // Margem de 1 min: o pagamento registrado pelo provedor pode chegar com o relógio dele.
  if (ultimoPagamentoEm !== null && ultimoPagamentoEm.getTime() >= cobrouEm - 60_000) return false;
  return mensagens.slice(cobranca + 1).some((m) => m.direction === "inbound" && (m.type === "image" || m.type === "document"));
}

/** O bloco do turno. Vazio quando o bloco de PAGAMENTO CONFIRMADO já diz tudo, ou quando não há comprovante. */
/**
 * Quando o Pix foi feito, como o banco imprime no comprovante (hora de Brasília): "de hoje, às 14:02", "de ontem, às
 * 09:15", "de 18/12, às 10:00". A agente repete isso ao confirmar: a cliente vê na hora que foi lido o comprovante certo.
 */
export function quandoFoiPago(pagoEm: Date, agora: Date): string {
  const dia = (d: Date) => new Intl.DateTimeFormat(tagDeIdioma("pt-BR"), { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const hora = new Intl.DateTimeFormat(tagDeIdioma("pt-BR"), { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(pagoEm);
  if (dia(pagoEm) === dia(agora)) return `de hoje, às ${hora}`;
  if (dia(pagoEm) === dia(new Date(agora.getTime() - 86_400_000))) return `de ontem, às ${hora}`;
  return `de ${dia(pagoEm).slice(0, 5)}, às ${hora}`;
}

/** A frase de confirmação com o valor e a hora lidos do comprovante. */
const confirmeComOQueLeu = (c: { valorCents: number; pagoEm: Date }, agora: Date) =>
  `- Na confirmação, repita o que leu do comprovante, para ela saber que chegou o certo: o Pix de ${reais(c.valorCents)} ${quandoFoiPago(c.pagoEm, agora)}. Ex.: "Recebi seu Pix de ${reais(c.valorCents)} ${quandoFoiPago(c.pagoEm, agora)} 🙏".`;

export function blocoDaConferencia(
  c: Conferencia,
  chave: ChavePixDaEmpresa,
  venda?: { produto: string; entregaSozinha: boolean },
  agora: Date = new Date(),
): string {
  if (c.tipo === "nao_confere" && c.outroRecebedor) {
    return [
      "",
      "",
      "PAGAMENTO PARA OUTRO RECEBEDOR (o sistema leu o comprovante; esta regra vence o roteiro)",
      `- O comprovante mostra que o dinheiro foi para outro nome, não para ${chave.holder}. Ele NÃO chegou aqui e a equipe não tem como confirmá-lo: não diga que caiu, que está em conferência, que é a mesma empresa nem que o material vai chegar, e não marque horário para dar resposta.`,
      `- Diga com carinho, em um ou dois balões: que viu o comprovante, o nome de quem recebeu como está nele, que esse pagamento não foi feito para nós, e que o nosso Pix sai sempre no nome de ${chave.holder}.`,
      "- Oriente a pessoa a procurar quem vendeu (o e-mail ou a página da compra) e, se não reconhecer, a falar com o banco dela. Não chame de golpe, não acuse ninguém, não cobre e não ofereça nada agora.",
      `- Chame o atendimento humano com o motivo "Pagou para outro recebedor: ver o comprovante".`,
    ].join("\n");
  }
  if (c.tipo === "nao_confere") {
    return [
      "",
      "",
      "COMPROVANTE COM DÚVIDA (o sistema leu o comprovante; esta regra vence o roteiro)",
      `- Motivo interno: ${c.motivo}. O pagamento NÃO está confirmado: não entregue, não diga que caiu e não cobre de novo.`,
      `- Não acuse ninguém e não peça outro comprovante. Diga em um balão que recebeu e que a equipe vai conferir, e chame o atendimento humano AGORA com o motivo "Pix pela chave: conferir o comprovante (${c.motivo})".`,
    ].join("\n");
  }
  if (c.tipo === "confere_valor") {
    return [
      "",
      "",
      "PIX RECEBIDO PELO COMPROVANTE (esta regra vence o roteiro)",
      `- ${reais(c.valorCents)} para ${chave.holder}: conferido e registrado no faturamento. NÃO cobre de novo e NÃO diga que o Pix não caiu.`,
      "- O valor não fecha sozinho com um produto desta conversa: não comece entrega que ainda não estava liberada.",
      `- Agradeça e diga que o pagamento de ${reais(c.valorCents)} caiu. Se não estiver claro a que ele se refere, chame o atendimento humano com o motivo "Pix de ${reais(c.valorCents)} conferido: ver o que liberar".`,
      confirmeComOQueLeu(c, agora),
    ].join("\n");
  }
  if ((c.tipo === "confere_principal" || c.tipo === "confere_produto") && venda) {
    return [
      "",
      "",
      "PAGAMENTO CONFIRMADO PELO COMPROVANTE (esta regra vence o roteiro)",
      `- ${reais(c.valorCents)} de *${venda.produto}*, para ${chave.holder}: conferido e registrado. NÃO cobre de novo e NÃO diga que a equipe vai conferir.`,
      venda.entregaSozinha
        ? "- Diga que o pagamento caiu e que a entrega já começa."
        : '- Diga que o pagamento caiu e siga o roteiro de quem pagou. Se o roteiro não disser como entregar, chame o atendimento humano com o motivo "Pix conferido: iniciar a entrega".',
      confirmeComOQueLeu(c, agora),
    ].join("\n");
  }
  return "";
}
