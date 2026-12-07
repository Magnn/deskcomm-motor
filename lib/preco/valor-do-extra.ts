/**
 * O VALOR DITO DE UMA COBRANÇA AVULSA É O CADASTRADO.
 *
 * Medido em produção em 19/10/2026: a pergunta nova é R$ 5 (`pricing.extras`), mas a agente escreveu "é R$ 130 por
 * pergunta" — o preço do trabalho principal — e, quando o Pix saiu com o valor certo, "corrigiu" o certo para o errado
 * ("quero corrigir uma coisa: o valor de uma pergunta nova é R$ 130, não os R$ 5"). O cliente achou caro e saiu. O valor
 * do Pix já vinha do cadastro; o que a agente DIZ não passava por nenhuma conferência.
 *
 * A regra, por frase: frase que fala de uma cobrança avulsa (pela palavra do nome dela, ex.: "pergunta") e diz um valor
 * em reais tem de dizer o valor cadastrado ou um múltiplo pequeno dele ("as três por R$ 15"). Frase que também fala do
 * trabalho principal fica de fora — comparar os dois ("o trabalho é R$ 130 e a pergunta é R$ 5") é legítimo.
 *
 * ─── A conta tem de fechar com a quantidade (20/10/2026) ──────────────────────────────────────────────────────────
 * Medido em produção: a agente listou SEIS perguntas, escreveu "Fica em R$ 35 o pacote" e mandou o Pix de sete; quando a
 * cliente fez a conta ("6x5=30"), defendeu o erro ("o pacote sai num valor único"). A régua de "qualquer múltiplo" deixava
 * passar, e a frase do valor nem citava a pergunta. Agora:
 *   • frase que diz QUANTAS ("as 6 perguntas", "três perguntas") e um valor: o valor é o unitário ou a quantidade × o unitário;
 *   • resposta com a marca `[[PIX: nome xN]]`: a quantidade dita no texto tem de ser N, e todo valor dito ao falar da
 *     cobrança, do pacote ou do total tem de ser o unitário ou N × o unitário.
 *
 * Pura.
 */
import { marcaDeExtraNoCorpo, nomesDoExtra, temPrecoPorQuantidade, totaisDoExtra, valorDaCobranca } from "./extras";
import type { Extra } from "./tipos";
import { reais } from "./tipos";

/**
 * Palavras do nome que não identificam a cobrança ("Pergunta NOVA", "Acompanhamento DO MÊS"). "chave" e "codigo" são
 * vocabulário do PAGAMENTO ("cole a chave", "pagar com chave", "o código do Pix"): medido em 07/12/2026, a "Chave da
 * Prosperidade" (R$ 27) fazia toda instrução de Pix pela chave em outro valor ser recusada — o restante de R$ 80 não
 * saiu e a cliente que pedia a chave ficou sem ela. O nome inteiro continua valendo pela outra palavra ("prosperidade").
 */
const PALAVRAS_GENERICAS = new Set(["nova", "novo", "novas", "novos", "mes", "unica", "unico", "extra", "avulsa", "avulso", "chave", "chaves", "codigo"]);
/** Quem fala do trabalho principal está comparando, não cobrando a avulsa. */
const PRODUTO_PRINCIPAL = /\btrabalh\w*/i;
/** Até quantas unidades uma quantidade dita é lida ("as três por R$ 15"). */
const MAX_UNIDADES = 10;

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** As palavras que identificam a cobrança numa frase: as do nome, com 5 letras ou mais e não genéricas. */
export function palavrasDoExtra(nome: string): string[] {
  return semAcento(nome)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length >= 5 && !PALAVRAS_GENERICAS.has(p));
}

/** Os valores em centavos ditos na frase: "R$ 130", "R$130,00", "R$ 1.300", "15 reais". */
export function valoresDitos(frase: string): number[] {
  const valores: number[] = [];
  const emCentavos = (s: string) => Math.round(Number(s.replace(/\./g, "").replace(",", ".")) * 100);
  for (const m of frase.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/gi)) valores.push(emCentavos(m[1]!));
  for (const m of frase.matchAll(/\b(\d+(?:,\d{1,2})?)\s*reais\b/gi)) valores.push(emCentavos(m[1]!));
  return valores.filter((v) => Number.isFinite(v) && v > 0);
}

/** Palavras de quantidade até o teto de unidades. */
const NUMERO_POR_EXTENSO: Record<string, number> = {
  uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
};

/** As quantidades ditas antes da palavra da cobrança: "6 perguntas", "as seis perguntas", "3 novas perguntas". */
export function quantidadesDitas(frase: string, palavra: string): number[] {
  const normalizada = semAcento(frase);
  const achadas: number[] = [];
  const padrao = new RegExp(`\\b(\\d{1,2}|${Object.keys(NUMERO_POR_EXTENSO).join("|")})\\s+(?:novas?\\s+)?${palavra}`, "g");
  for (const m of normalizada.matchAll(padrao)) {
    const n = /^\d+$/.test(m[1]!) ? Number(m[1]) : NUMERO_POR_EXTENSO[m[1]!]!;
    if (n >= 1 && n <= MAX_UNIDADES) achadas.push(n);
  }
  return achadas;
}

/** Fala do valor do conjunto, sem citar a cobrança pelo nome: "Fica em R$ 35 o pacote", "o total", "tudo num Pix só". */
const FALA_DO_CONJUNTO = /\b(pacote|total|todas|tudo|juntas?|num (?:codigo|pix|pagamento) so)\b/;
/** Quantidade sem o nome da cobrança: "as três por R$ 15", "as 2 por R$ 10". */
const QUANTIDADE_SOLTA = /\b(?:duas|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|[2-9]|10)\s+(?!reais\b)[a-z]/;

function frases(corpo: string): string[] {
  return corpo.split(/(?<=[.!?…])\s+|\n+/).map((f) => f.trim()).filter(Boolean);
}

/**
 * ─── O produto principal tem nome próprio (23/10/2026) ─────────────────────────────────────────────────────────────
 * Medido em produção: 32 mensagens de 17 leads recusadas num dia. A "Simpatia de Abertura de Caminhos" (R$ 27) era
 * identificada pela palavra "abertura" — e toda frase "a Abertura do Coração é R$ 130", o produto principal, virava
 * "simpatia com valor errado". O mesmo com "prosperidade", "caminhos" e "proteção". A agente reescrevia fugindo do
 * preço ("prefere Pix ou cartão?") e o lead que perguntou o valor esperava minutos. Agora:
 *   • palavra que está no nome de um produto principal não identifica uma cobrança avulsa;
 *   • frase que cita um produto principal pelo nome inteiro é do produto principal, como "trabalho".
 */
function produtoPrincipalCitado(normalizada: string, nomes: readonly string[]): boolean {
  return nomes.some((nome) => {
    const n = semAcento(nome).trim();
    return n.length >= 4 && normalizada.includes(n);
  });
}

/**
 * O motivo da recusa quando a mensagem diz um valor errado para uma cobrança avulsa; `null` quando está tudo certo.
 * O motivo volta ao modelo, que reescreve. `produtosPrincipais`: os nomes do que o agente vende como trabalho
 * (`pricing.list_product_links`).
 */
export function valorErradoDeExtra(
  corpo: string,
  extras: readonly Extra[],
  produtosPrincipais: readonly string[] = [],
  /** O balão anterior deste turno: "*Código da Conexão*…" num balão, "São R$ 130" no seguinte. */
  balaoAnterior = "",
): string | null {
  const titulado = valorErradoDoTitulo(corpo, extras, produtosPrincipais, balaoAnterior);
  if (titulado) return titulado;
  const marca = marcaDeExtraNoCorpo(corpo, extras);
  if (marca.tipo === "uma") {
    const erro = contaDaMarcaErrada(corpo, marca.extra, marca.quantidade);
    if (erro) return erro;
  }
  const palavrasDoPrincipal = new Set(produtosPrincipais.flatMap((nome) => palavrasDoExtra(nome)));
  for (const frase of frases(corpo)) {
    if (PRODUTO_PRINCIPAL.test(frase)) continue;
    const valores = valoresDitos(frase);
    if (valores.length === 0) continue;
    const normalizada = semAcento(frase);
    if (produtoPrincipalCitado(normalizada, produtosPrincipais)) continue;
    // Duas cobranças podem dividir uma palavra ("Pergunta nova" e "Pergunta da Terceira Pessoa"): a frase
    // está certa se o valor serve a UMA delas. Exigir de todas travava qualquer valor — em 20/11/2026 a
    // pergunta de R$ 7 era recusada "porque a da terceira pessoa é R$ 27", 8 vezes seguidas, e o lead ficou sem resposta.
    // Mas se a frase diz o NOME INTEIRO de uma cobrança ("pergunta nova"), só essa conta.
    const citadas = extras
      .map((extra) => ({ extra, palavras: palavrasDoExtra(extra.name).filter((p) => !palavrasDoPrincipal.has(p)) }))
      // "o MEU acompanhamento todos os dias" descreve o trabalho, não cita o Acompanhamento do mês (03/12/2026: a oferta
      // de R$ 130 era recusada e a agente reescrevia com R$ 360).
      .filter(({ palavras }) => palavras.length > 0 && palavras.some((p) => new RegExp(`(?<!\\b(?:meu|minha|nosso|nossa) )\\b${p}`).test(normalizada)));
    const peloNome = citadas.filter(({ extra }) => normalizada.includes(semAcento(extra.name)));
    let primeiroErro: string | null = null;
    let algumaAceita = false;
    for (const { extra, palavras } of peloNome.length > 0 ? peloNome : citadas) {
      const erro = erroDoValorNaFrase(extra, frase, palavras, valores);
      if (erro === null) {
        algumaAceita = true;
        break;
      }
      primeiroErro ??= erro;
    }
    if (!algumaAceita && primeiroErro !== null) return primeiroErro;
  }
  return null;
}

/** O erro do valor dito numa frase que cita ESTA cobrança, ou `null` se os valores servem a ela. */
function erroDoValorNaFrase(
  extra: Extra,
  frase: string,
  palavras: readonly string[],
  valores: readonly number[],
): string | null {
  const ditas = palavras.flatMap((p) => quantidadesDitas(frase, p));
  // Lista as opções da tabela ("2 por R$ 10, 3 por R$ 15"): cada valor tem de ser um total da tabela.
  const listaOpcoes = temPrecoPorQuantidade(extra) && valores.length > 1;
  // Disse QUANTAS: o valor é o unitário ou exatamente o total daquela quantidade.
  if (ditas.length > 0 && !listaOpcoes) {
    const aceitos = new Set([extra.price_cents, ...ditas.map((n) => valorDaCobranca(extra, n))]);
    const fora = valores.find((v) => !aceitos.has(v));
    return fora === undefined ? null : contaErrada(extra, ditas[0]!, fora);
  }
  // Múltiplo só quando a frase fala de mais de uma: em 19–20/11/2026 "o *Sentimento da Fotografia* é R$ 30, uma vez
  // só" (cadastro R$ 15) passou três vezes porque 30 = 2 × 15.
  const normalizada = semAcento(frase);
  const maisDeUma =
    palavras.some((p) => new RegExp(`\\b${p}s\\b`).test(normalizada)) ||
    FALA_DO_CONJUNTO.test(normalizada) ||
    QUANTIDADE_SOLTA.test(normalizada);
  const totais = new Set(maisDeUma ? totaisDoExtra(extra) : [extra.price_cents]);
  const errado = valores.find((v) => !totais.has(v));
  if (errado === undefined) return null;
  return (
    `O valor de *${extra.name}* é ${reais(extra.price_cents)} — é o valor desta cobrança, não o do trabalho principal. ` +
    `A sua mensagem diz ${reais(errado)}. Reescreva dizendo ${reais(extra.price_cents)} por ${extra.name.toLowerCase()} ` +
    `(${temPrecoPorQuantidade(extra) ? "ou o total da tabela" : "ou um múltiplo exato"}, para mais de uma) e NÃO "corrija" o valor depois: o valor do Pix é o certo.`
  );
}

/** "São R$ 130.": o valor sem dizer de quê. Vale para o que o balão citou por último. */
const VALOR_SOLTO = /^(?:s[ãa]o|[ée]|fica|custa|sai)\b/i;

/**
 * O TÍTULO DA COBRANÇA TAMBÉM IDENTIFICA A COBRANÇA (`nomesDoExtra`). Título tem nome próprio ("Código da Conexão"): vale a
 * frase que o cita e a frase solta de valor no mesmo balão ou no seguinte. A régua de palavras soltas não serve aqui:
 * "código" é também o código do Pix.
 */
function valorErradoDoTitulo(
  corpo: string,
  extras: readonly Extra[],
  produtosPrincipais: readonly string[],
  balaoAnterior: string,
): string | null {
  for (const extra of extras) {
    const titulo = extra.report?.title;
    if (!titulo) continue;
    const nome = nomesDoExtra({ name: titulo, report: undefined })[0];
    if (nome === undefined) continue;
    const citado = semAcento(`${balaoAnterior}\n${corpo}`).includes(nome);
    if (!citado) continue;
    const totais = new Set(totaisDoExtra(extra));
    for (const frase of frases(corpo)) {
      const normalizada = semAcento(frase);
      if (PRODUTO_PRINCIPAL.test(frase) || produtoPrincipalCitado(normalizada, produtosPrincipais)) continue;
      if (!normalizada.includes(nome) && !VALOR_SOLTO.test(frase)) continue;
      const errado = valoresDitos(frase).find((v) => !totais.has(v));
      if (errado !== undefined) {
        return (
          `O valor de *${titulo}* é ${reais(extra.price_cents)}, e a sua mensagem diz ${reais(errado)}. ` +
          `Reescreva com ${reais(extra.price_cents)}: ${reais(errado)} não é o valor deste produto.`
        );
      }
    }
  }
  return null;
}

function contaErrada(extra: Extra, quantidade: number, dito: number): string {
  const total = reais(valorDaCobranca(extra, quantidade));
  if (temPrecoPorQuantidade(extra)) {
    return `A conta está errada: ${quantidade} de ${extra.name.toLowerCase()} custa ${total} pela tabela, e a sua mensagem diz ${reais(dito)}. Reescreva com ${total}.`;
  }
  return (
    `A conta está errada: ${quantidade} × ${reais(extra.price_cents)} (${extra.name.toLowerCase()}) = ${total}, ` +
    `e a sua mensagem diz ${reais(dito)}. Não existe valor de pacote nem desconto: o total é sempre a quantidade × o valor. ` +
    `Reescreva com ${total}.`
  );
}

/**
 * A resposta que cobra com `[[PIX: nome xN]]`: a quantidade dita tem de ser N, e o valor dito ao falar da cobrança, do
 * pacote ou do total, o unitário ou N × o unitário.
 */
function contaDaMarcaErrada(corpo: string, extra: Extra, quantidade: number): string | null {
  const palavras = palavrasDoExtra(extra.name);
  const total = valorDaCobranca(extra, quantidade);
  const comTabela = temPrecoPorQuantidade(extra);
  const totais = new Set(totaisDoExtra(extra));
  for (const frase of frases(corpo)) {
    if (PRODUTO_PRINCIPAL.test(frase)) continue;
    const normalizada = semAcento(frase);
    const citaACobranca = palavras.some((p) => new RegExp(`\\b${p}`).test(normalizada));
    const ditos = valoresDitos(frase);
    // Frase com preço, numa cobrança com tabela, pode estar só mostrando as opções.
    if (citaACobranca && !(comTabela && ditos.length > 0)) {
      const outra = palavras.flatMap((p) => quantidadesDitas(frase, p)).find((n) => n > 1 && n !== quantidade);
      if (outra !== undefined) {
        return (
          `Você combinou ${outra} ${extra.name.toLowerCase()}, mas a marca cobra ${quantidade}. ` +
          `Use ${"[[PIX: " + extra.name + " x" + outra + "]]"} — ${reais(valorDaCobranca(extra, outra))} no total.`
        );
      }
    }
    if (!citaACobranca && !FALA_DO_CONJUNTO.test(normalizada)) continue;
    const listaOpcoes = comTabela && ditos.length > 1;
    const fora = ditos.find((v) => (listaOpcoes ? !totais.has(v) : v !== extra.price_cents && v !== total));
    if (fora !== undefined) return contaErrada(extra, quantidade, fora);
  }
  // A MARCA COBRA VÁRIAS E O TEXTO SÓ DIZ UMA. Medido em 26–27/11/2026: "Vamos por ela: *R$ 27*, uma mesa só" com
  // `x5` (Pix de R$ 135) e "*R$ 27* por pergunta" com `x3` (Pix de R$ 81): a pessoa leu um valor e o Pix pediu outro.
  if (quantidade > 1 && !comTabela) {
    const ditos = valoresDitos(corpo);
    const soUma = COBRA_MENOS_DE_PROPOSITO.test(semAcento(corpo)) || /\buma\s+\S+\s+so\b/.test(semAcento(corpo));
    if (soUma || (ditos.includes(extra.price_cents) && !ditos.includes(total))) {
      return (
        `A marca cobra ${quantidade} ${extra.name.toLowerCase()} (${reais(total)} no Pix), mas a sua mensagem ` +
        (soUma ? `diz que é uma só. Se é uma, use [[PIX: ${extra.name}]]. ` : `só diz ${reais(extra.price_cents)}. `) +
        `Se são ${quantidade}, diga o total: ${quantidade} × ${reais(extra.price_cents)} = ${reais(total)}.`
      );
    }
  }
  return null;
}

/**
 * ─── A quantidade combinada antes (30/10/2026) ─────────────────────────────────────────────────────────────────────
 * Medido em produção: o cliente tinha DUAS perguntas — a própria agente escreveu "as suas duas perguntas" três vezes no
 * dia —, e na hora de cobrar a resposta só dizia "a pergunta nova é R$ 5" com `[[PIX: Pergunta nova]]`. O Pix saiu de
 * R$ 5, ele pagou, e a agente abriu a mesa "para as suas duas perguntas". A conferência de cima só lê a resposta; a
 * quantidade estava nas mensagens de antes. Decisão do dono: R$ 5 dá direito a UMA pergunta — duas são R$ 10.
 *
 * Agora: a quantidade dita na conversa DESDE A ÚLTIMA COBRANÇA (pelas duas pontas) vale para a marca. Se a conversa
 * diz N e a marca cobra menos, o envio volta com a marca certa. A saída é dizer, na própria resposta, que cobra só uma
 * agora ("só uma por enquanto", "começa por uma") — aí a pessoa sabe o que está pagando.
 */
const COBRA_MENOS_DE_PROPOSITO = /\b(?:so|apenas|somente)\s+(?:uma|1)\b|\buma\s+(?:de\s+cada\s+vez|por\s+vez)\b|\bcomec\w*\s+por\s+uma\b/;
/** Mensagem nossa que já levou uma cobrança: dali para trás a quantidade é de outro pagamento. */
const JA_COBROU = /(?:^|\s)000201|\[\[PIX:|pra pagar no pix|buy\.stripe\.com/i;

type Fala = { direction: "inbound" | "outbound"; body: string };

/** As falas da conversa (as duas pontas) desde a última mensagem nossa que levou uma cobrança. Pura. */
export function falasDesdeAUltimaCobranca(mensagens: readonly Fala[]): Fala[] {
  const falas: Fala[] = [];
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    const m = mensagens[i]!;
    if (m.direction === "outbound" && JA_COBROU.test(m.body ?? "")) break;
    if ((m.body ?? "").trim() !== "") falas.unshift(m);
  }
  return falas;
}

/**
 * O motivo da recusa quando a marca cobra MENOS unidades do que a conversa combinou; `null` quando está certo.
 * `conversa`: as falas desde a última cobrança (`falasDesdeAUltimaCobranca`), com os balões já enviados neste turno no
 * fim — o "cobro só uma agora" pode ter ido no balão de antes da marca.
 */
export function quantidadeMenorQueACombinada(corpo: string, extras: readonly Extra[], conversa: readonly Fala[]): string | null {
  const marca = marcaDeExtraNoCorpo(corpo, extras);
  if (marca.tipo !== "uma" || (marca.extra.valid_days ?? 1) > 1) return null;
  const ultimaDela = conversa.map((f) => f.direction).lastIndexOf("inbound");
  const desteTurno = [...conversa.slice(ultimaDela + 1).map((f) => f.body), corpo];
  if (desteTurno.some((texto) => COBRA_MENOS_DE_PROPOSITO.test(semAcento(texto)))) return null;
  const palavras = palavrasDoExtra(marca.extra.name);
  const comTabela = temPrecoPorQuantidade(marca.extra);
  // Com tabela, a frase que diz preço está oferecendo as opções ("4 perguntas por R$ 17"), não combinando a quantidade.
  const semOfertaDePreco = (texto: string) => (comTabela ? frases(texto).filter((f) => valoresDitos(f).length === 0).join("\n") : texto);
  const combinada = Math.max(
    0,
    ...[...conversa.map((f) => f.body), corpo].flatMap((texto) => palavras.flatMap((p) => quantidadesDitas(semOfertaDePreco(texto), p))),
  );
  if (combinada <= marca.quantidade) return null;
  const nome = marca.extra.name;
  const total = reais(valorDaCobranca(marca.extra, combinada));
  return (
    (comTabela
      ? `A conversa combinou ${combinada} ${nome.toLowerCase()}: o total da tabela é ${total}, mas a marca cobra ${marca.quantidade}. `
      : `A conversa combinou ${combinada} ${nome.toLowerCase()}, e cada uma é ${reais(marca.extra.price_cents)}: ` +
        `o total é ${combinada} × ${reais(marca.extra.price_cents)} = ${total}, mas a marca cobra ${marca.quantidade}. `) +
    `Reescreva dizendo o total e use [[PIX: ${nome} x${combinada}]]. ` +
    `Só cobre menos se a pessoa escolheu pagar uma agora — e então diga isso na resposta ("cobro só uma agora").`
  );
}

/**
 * O TRABALHO NÃO SAI PELO VALOR DE UMA COBRANÇA AVULSA. Medido em 22/11/2026: a agente escreveu "O seu *Desbloqueio dos
 * Caminhos* é *R$ 60*" a quem nunca reclamou do preço (piso do turno: R$ 130). A trava de promessas deixa passar o valor
 * exato de uma avulsa (`precosLiberadosCents`) e o Acompanhamento do mês custa R$ 60: o desconto do trabalho passou como
 * se fosse o Acompanhamento, e o Pix seguinte saiu de R$ 130.
 *
 * Frase que cita um produto principal pelo nome, não cita nenhuma avulsa e diz um valor abaixo do piso que não é valor
 * do principal neste turno (entrada, valor aceito) → recusa. Pura.
 */
export function trabalhoNoValorDeExtra(
  corpo: string,
  extras: readonly Extra[],
  produtosPrincipais: readonly string[],
  pisoCents: number | undefined,
  valoresDoPrincipalNoTurno: readonly number[],
): string | null {
  if (pisoCents === undefined) return null;
  const valoresDeExtra = new Set(extras.flatMap((e) => totaisDoExtra(e)));
  for (const frase of frases(corpo)) {
    const n = semAcento(frase);
    if (!produtoPrincipalCitado(n, produtosPrincipais)) continue;
    if (extras.some((e) => palavrasDoExtra(e.name).some((p) => n.includes(p)))) continue;
    const errado = valoresDitos(frase).find((v) => v < pisoCents && valoresDeExtra.has(v) && !valoresDoPrincipalNoTurno.includes(v));
    if (errado !== undefined) {
      return (
        `Envio recusado: ${reais(errado)} é o valor de uma cobrança à parte, não do trabalho. Neste turno o trabalho vale ${reais(pisoCents)} ` +
        "(o bloco PREÇO E NEGOCIAÇÃO): o valor só desce quando ela disser que não cabe. Reescreva com o valor do bloco."
      );
    }
  }
  return null;
}
