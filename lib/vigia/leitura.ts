/**
 * A LEITURA DA VIGIA — independente de propósito.
 *
 * A vigia audita o que o agente fez. Se ela lesse a conversa com as mesmas funções que o agente usa para decidir
 * (`lib/preco/estado-da-negociacao.ts`), um defeito de leitura ficaria invisível dos dois lados: medido em
 * 28/11/2026, "Consigo 20: 00 reais hoje" virou R$ 0 na leitura do agente, e um auditor que usasse a mesma leitura
 * também veria R$ 0 e acharia certo recusar. Aqui a leitura é própria, mais larga, e erra para o lado de apontar.
 * Pura.
 */

export interface MensagemDaVigia {
  direction: "inbound" | "outbound" | string;
  body: string | null;
  created_at: string;
  type?: string | null;
}

/** Uma rodada: o que ela escreveu em seguida e o que o agente respondeu antes da próxima fala dela. */
export interface Rodada {
  ela: MensagemDaVigia[];
  resposta: MensagemDaVigia[];
  /** Quando a rodada começou (a primeira mensagem dela). */
  em: string;
  /** Índice da rodada a partir do preço dito: 0 = a primeira depois do preço; negativo = antes. */
  depoisDoPreco: boolean;
}

const PRECO = /R\$\s?\d/;

export function rodadas(mensagens: readonly MensagemDaVigia[]): Rodada[] {
  const saida: Rodada[] = [];
  let precoDito = false;
  let atual: Rodada | null = null;
  for (const m of mensagens) {
    if (m.direction === "inbound") {
      if (atual === null || atual.resposta.length > 0) {
        atual = { ela: [], resposta: [], em: m.created_at, depoisDoPreco: precoDito };
        saida.push(atual);
      }
      atual.ela.push(m);
    } else if (m.direction === "outbound") {
      if (atual !== null) atual.resposta.push(m);
      if (PRECO.test(m.body ?? "")) precoDito = true;
    }
  }
  return saida;
}

export const texto = (ms: readonly MensagemDaVigia[]): string => ms.map((m) => m.body ?? "").join("\n");

const DEZENAS: Record<string, number> = {
  dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80,
  noventa: 90, cem: 100,
};
const UNIDADES: Record<string, number> = { um: 1, dois: 2, tres: 3, "três": 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const POR_EXTENSO = new RegExp(
  `\\b(${Object.keys(DEZENAS).join("|")})(?:\\s+e\\s+(${Object.keys(UNIDADES).join("|")}))?\\b`,
  "gi",
);
/** Depois do número, o que mostra que não é dinheiro. */
const NAO_E_DINHEIRO = /^\s*(?:anos?|dias?|meses|m[êe]s|horas?|h\b|min|minutos|x\b|vezes|%|filhos?|cartas?|kg|km|semanas?)/i;
/** Antes do número, o que mostra que não é dinheiro ("dia 20", "às 20", "carta 3"). */
const ANTES_NAO_E_DINHEIRO = /(?:dia|dias|[àa]s|carta|n[úu]mero|n[ºo°]|parcela de|em)\s*$/i;

/**
 * Os valores em reais que aparecem no texto, como a pessoa escreve: "20", "R$ 20", "20,00", "20: 00", "trinta",
 * "vinte e cinco". Sem contexto de verbo: quem decide o que conta é o detector.
 */
export function valoresDitos(t: string): number[] {
  const normal = t
    .replace(POR_EXTENSO, (_m, d: string, u?: string) =>
      String((DEZENAS[d.toLowerCase()] ?? 0) + (u ? (UNIDADES[u.toLowerCase()] ?? 0) : 0)),
    )
    .replace(/(?<!\d)(\d{1,4})\s*[:.,]\s*(\d{2})(?!\d)/g, "$1");
  const valores: number[] = [];
  for (const m of normal.matchAll(/(?<!\d)(\d{1,4})(?!\d)/g)) {
    const i = m.index ?? 0;
    if (m[1]!.startsWith("0")) continue;
    if (NAO_E_DINHEIRO.test(normal.slice(i + m[0].length))) continue;
    if (ANTES_NAO_E_DINHEIRO.test(normal.slice(0, i))) continue;
    valores.push(Number(m[1]));
  }
  return valores;
}

/** Os valores com "R$" que o agente disse. */
export function valoresComCifrao(t: string): number[] {
  return [...t.matchAll(/R\$\s?\*?\s?(\d{1,4})(?:[.,](\d{2}))?/g)].map((m) => Number(m[1]));
}

/**
 * A resposta levou um meio de pagamento? Link de cobrança, código copia-e-cola, instrução de copiar a chave, ou a
 * mensagem de Pix com valor. Genérico: não depende de banco, empresa nem chave de ninguém.
 */
const MEIO_DE_PAGAMENTO =
  /https?:\/\/\S*(?:stripe|checkout|pay|pagamento|pagar|cakto|mercadopago|asaas|kiwify|hotmart)|000201|copia\s+e\s+cola|toque\s+e\s+segure\s+na\s+chave|pra\s+pagar\s+no\s+pix|para\s+pagar\s+no\s+pix|chave\s+(?:pix\s+)?[:é]|no\s+nome\s+de\s+\*/i;
/** A chave sozinha numa mensagem, como o agente manda para ser copiada: e-mail, telefone, CPF/CNPJ ou aleatória. */
const SO_A_CHAVE = /^\s*(?:\S+@\S+\.\S+|\+?\d[\d\s().-]{9,}\d|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*$/i;
const ANUNCIO_DA_CHAVE = /chave\s+do\s+pix\s+de\s+R\$|voc[êe]\s+entra\s+com\s+R\$\s?\d+\s+agora/i;
export const levouMeioDePagamento = (resposta: readonly MensagemDaVigia[]): boolean =>
  resposta.some((m) => MEIO_DE_PAGAMENTO.test(m.body ?? "") || SO_A_CHAVE.test(m.body ?? "")) ||
  // "você entra com R$ 15 agora… a chave vai na mensagem seguinte": o anúncio com valor E a chave sozinha logo depois.
  (resposta.some((m) => ANUNCIO_DA_CHAVE.test(m.body ?? "")) && resposta.some((m) => SO_A_CHAVE.test(m.body ?? "")));

/** Todo valor da configuração e do roteiro, em reais: chaves terminadas em `_cents` e todo "R$ N" escrito em texto. */
export function valoresDaConfig(config: unknown): Set<number> {
  const saida = new Set<number>();
  const andar = (v: unknown, chave: string) => {
    if (typeof v === "number" && /_cents$/.test(chave)) saida.add(Math.round(v / 100));
    // O roteiro escreve valores ("entre R$ 380 e R$ 600" como âncora): o que está escrito na config também é tabela.
    else if (typeof v === "string") {
      for (const x of valoresComCifrao(v.replace(/R\$\s?(\d{1,4})\s+e\s+(\d{1,4})/g, "R$ $1 e R$ $2"))) saida.add(x);
    }
    else if (Array.isArray(v)) v.forEach((x) => andar(x, chave));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) andar(x, k);
  };
  andar(config, "");
  return saida;
}
