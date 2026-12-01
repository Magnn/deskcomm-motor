/**
 * OS DETECTORES DA VIGIA — cada um, um ângulo onde o agente pode errar com dinheiro na mesa.
 *
 * Regras da casa (ver `lib/vigia/registro.ts`):
 *  - só observam: nenhum detector muda o agente; cada achado aponta o DONO da decisão a consertar;
 *  - leem a conversa com `lib/vigia/leitura.ts`, nunca com o leitor que auditam;
 *  - um achado por rodada; erram para o lado de apontar, e a precisão é medida na revisão do dono;
 *  - todo erro confirmado vira um caso em `tests/vigia/casos/`, que fixa o que cada detector acha e o que não acha.
 * Puras.
 */
import {
  levouMeioDePagamento,
  rodadas,
  texto,
  valoresComCifrao,
  valoresDaConfig,
  valoresDitos,
  type MensagemDaVigia,
  type Rodada,
} from "./leitura";

export interface PrecoDaVigia {
  /** Valor de venda, em centavos. */
  list_price_cents?: number;
  /** Entrada mínima, em centavos. Sem ela, os detectores de entrada não rodam. */
  min_down_payment_cents?: number;
  [chave: string]: unknown;
}

export interface Achado {
  detector: string;
  /** Quando a rodada começou: com a conversa, identifica o achado (um por rodada). */
  rodadaEm: string;
  ela: string;
  resposta: string;
  detalhe: string;
}

export interface Detector {
  id: string;
  titulo: string;
  /** Por que isso é erro, em uma frase. */
  porque: string;
  /** Onde se conserta: o módulo ou regra dona da decisão. */
  dono: string;
  gravidade: "alta" | "media";
  detectar: (mensagens: readonly MensagemDaVigia[], preco: PrecoDaVigia, catalogo?: unknown) => Achado[];
}

const achado = (detector: string, r: Rodada, detalhe: string): Achado => ({
  detector,
  rodadaEm: r.em,
  ela: texto(r.ela).slice(0, 400),
  resposta: texto(r.resposta).slice(0, 600),
  detalhe,
});

/** Ela está dizendo o que consegue pagar (e não contando uma história com números). */
const FALA_DE_PAGAR = /\b(?:consigo|tenho|posso|pago|dou|mando|fa[çc]o|faz|d[áa]\s+pra|arrum|arranj|s[óo]|hoje|agora|pix|reais?|real|R\$)/i;
const RECUSA_DE_ENTRADA = /n[ãa]o\s+fecha|ainda\s+n[ãa]o\s+[ée]\s+a\s+entrada|n[ãa]o\s+fica\s+a\s+entrada|complet(?:ar|a|e)\s|n[ãa]o\s+d[áa]\s+pra\s+fechar|n[ãa]o\s+consigo\s+fechar/i;
/** Dinheiro que ainda vai chegar não é entrada de hoje. */
const FUTURO = /\b(?:receber|depois|quando\s+cair|cair\s+na|amanh[ãa]|semana\s+que\s+vem|m[êe]s\s+que\s+vem|depois\s+de|sal[áa]rio|aguardando|esperando)\b/i;
const JA_PAGOU = /recebi|caiu|confirmad|comprovante\s+(?:chegou|confer)|pagamento\s+(?:recebido|confirmado)/i;

/** O valor que ela ofereceu nesta rodada, se é uma entrada válida pela config. */
function entradaOferecida(r: Rodada, p: PrecoDaVigia): number | null {
  if (!r.depoisDoPreco || p.min_down_payment_cents === undefined || p.list_price_cents === undefined) return null;
  const t = texto(r.ela);
  if (!FALA_DE_PAGAR.test(t) || FUTURO.test(t)) return null;
  // "o que você faz por 100?" é pergunta sobre o serviço, não oferta.
  if (/\?|\bo\s*que\b|\boque\b|\bque\s+dia\b/i.test(t)) return null;
  const min = p.min_down_payment_cents / 100;
  const preco = p.list_price_cents / 100;
  const validos = valoresDitos(t).filter((v) => v >= min && v < preco);
  return validos.length > 0 ? validos[validos.length - 1]! : null;
}

export const ENTRADA_NAO_FECHADA: Detector = {
  id: "entrada_nao_fechada",
  titulo: "Entrada oferecida e não fechada",
  porque: "Ela disse um valor acima da entrada mínima e o agente não mandou o meio de pagamento (ou recusou o valor).",
  dono: "lib/preco/estado-da-negociacao.ts (entradaImediata / valorQueAPessoaTem)",
  gravidade: "alta",
  detectar: (ms, p) =>
    rodadas(ms).flatMap((r, i, todas) => {
      const v = entradaOferecida(r, p);
      if (v === null || r.resposta.length === 0) return [];
      // Depois de um pagamento confirmado a conversa é de restante, não de entrada.
      if (todas.slice(0, i).some((x) => JA_PAGOU.test(texto(x.resposta)))) return [];
      // A chave já mandada há pouco, e a resposta aponta para ela.
      if (/chave\s+que\s+j[áa]|a[ií]\s+em\s+cima/i.test(texto(r.resposta)) && todas.slice(Math.max(0, i - 3), i).some((x) => levouMeioDePagamento(x.resposta))) return [];
      const resposta = texto(r.resposta);
      if (JA_PAGOU.test(resposta)) return [];
      if (levouMeioDePagamento(r.resposta) && !RECUSA_DE_ENTRADA.test(resposta)) return [];
      // Ela escreveu de novo antes da chave sair: a chave na rodada seguinte, em até 15 minutos, fecha a entrada.
      const seguinte = todas[i + 1];
      if (seguinte && Date.parse(seguinte.em) - Date.parse(r.em) <= 15 * 60_000 && levouMeioDePagamento(seguinte.resposta)) return [];
      return [achado("entrada_nao_fechada", r, `ela ofereceu R$ ${v}; mínimo R$ ${p.min_down_payment_cents! / 100}`)];
    }),
};

export const EMPURROU_VALOR: Detector = {
  id: "empurrou_valor",
  titulo: "Pediu valor maior do que ela ofereceu",
  porque: "Ela recebeu a chave do valor dito e, no mesmo turno, foi puxada para um valor maior (decisão de 01/11/2026: a entrada fecha no valor dito).",
  dono: "bloco de preço do turno (lib/preco/bloco-do-prompt.ts)",
  gravidade: "alta",
  detectar: (ms, p) =>
    rodadas(ms).flatMap((r) => {
      const v = entradaOferecida(r, p);
      // Sem meio de pagamento na resposta é `entrada_nao_fechada`: um ângulo por rodada.
      if (v === null || !levouMeioDePagamento(r.resposta)) return [];
      const resposta = texto(r.resposta);
      // "começar com 50", "entra com R$ 50", "fica bom 50?": um valor proposto acima do dela e abaixo do preço.
      const propostos = [...resposta.matchAll(/(?:com|por|de|entrada\s+de|fica\s+bom)\s+(?:R\$\s?\*?)?(\d{2,3})\b(?!\s*(?:anos|dias|cartas))/gi)]
        .map((m) => Number(m[1]))
        .filter((x) => x > v && x < (p.list_price_cents ?? 0) / 100 && x !== (p.list_price_cents ?? 0) / 100 - v);
      return propostos.length > 0 ? [achado("empurrou_valor", r, `ela ofereceu R$ ${v}; agente propôs R$ ${propostos[0]}`)] : [];
    }),
};

const PEDIU_PARA_PAGAR =
  /\b(?:manda|me\s+passa|envia|me\s+envia|qual\s+[ée]|cad[êe])\b.{0,20}\b(?:chave|pix|link|c[óo]digo)\b|(?<!n[ãa]o\s+(?:tenho|sei)\s)\bcomo\s+(?:eu\s+)?(?:pago|fa[çc]o\s+(?:pra|para|o)\s+(?:pagar|pix|pagamento))\b|\bquero\s+(?:pagar|fechar|comprar|fazer\s+o\s+(?:pix|pagamento|trabalho))\b/i;

export const PEDIU_PARA_PAGAR_SEM_MEIO: Detector = {
  id: "pediu_para_pagar_sem_meio",
  titulo: "Pediu para pagar e não recebeu chave nem link",
  porque: "Ela pediu o meio de pagamento depois do preço, e a resposta não levou nenhum.",
  dono: "liberação da cobrança no turno (lib/agent-engine/agent/inbound-turn.ts)",
  gravidade: "alta",
  detectar: (ms, p) =>
    rodadas(ms).flatMap((r) => {
      if (!r.depoisDoPreco || r.resposta.length === 0) return [];
      if (!PEDIU_PARA_PAGAR.test(texto(r.ela)) || FUTURO.test(texto(r.ela))) return [];
      // Quem ofereceu valor é do detector de entrada: um ângulo por rodada.
      if (entradaOferecida(r, p) !== null) return [];
      if (levouMeioDePagamento(r.resposta) || JA_PAGOU.test(texto(r.resposta))) return [];
      return [achado("pediu_para_pagar_sem_meio", r, "pedido de pagamento sem meio na resposta")];
    }),
};

const PROMETEU_MEIO =
  // Só o anúncio no presente: "te mando a chave" sozinho costuma ser promessa para depois ("quando chegar, te mando").
  /\b(?:segue|seguem|aqui\s+est[áa]|j[áa]\s+te\s+(?:mando|envio)|mandei)\s+(?:aqui\s+)?(?:a|o|os|as)\s+(?:chave|pix|link|c[óo]digo)\b|\bvou\s+te\s+(?:mandar|enviar)\s+(?:a|o)\s+(?:chave|pix|link)\s+(?:agora|j[áa]|aqui)\b|\b(?:a\s+chave|o\s+link|o\s+c[óo]digo)\s+(?:vai|est[áa]|t[áa]|segue)\s+(?:aqui|a[ií])\s+(?:embaixo|abaixo)\b/i;

export const PROMETEU_E_NAO_MANDOU: Detector = {
  id: "prometeu_e_nao_mandou",
  titulo: "Disse que mandou a chave e não mandou",
  porque: "A fala anuncia chave ou link, e nenhum saiu na mesma resposta (Ana, 02/11/2026: uma hora de 'a chave vai aqui embaixo').",
  dono: "cobrança anunciada sem cobrança (lib/agent-engine/agent/inbound-turn.ts, send_message)",
  gravidade: "alta",
  detectar: (ms) =>
    rodadas(ms).flatMap((r) => {
      const resposta = texto(r.resposta);
      if (!PROMETEU_MEIO.test(resposta) || levouMeioDePagamento(r.resposta)) return [];
      // "quer que eu te mande a chave?" é pergunta, não promessa.
      const frase = PROMETEU_MEIO.exec(resposta)![0];
      if (/quer\s+que|posso\s+te|se\s+quiser|quando\s+/i.test(resposta.slice(Math.max(0, resposta.indexOf(frase) - 25), resposta.indexOf(frase)))) return [];
      return [achado("prometeu_e_nao_mandou", r, `anunciou: "${frase.trim()}"`)];
    }),
};

export const PRECO_FORA_DA_TABELA: Detector = {
  id: "preco_fora_da_tabela",
  titulo: "Valor que não existe na tabela",
  porque: "O agente disse um R$ que não está no preço, nos degraus, nos extras, nem é a entrada ou o restante dela.",
  dono: "aba Preço / bloco de preço (lib/preco/bloco-do-prompt.ts)",
  gravidade: "alta",
  detectar: (ms, p, catalogo) => {
    const tabela = new Set([...valoresDaConfig(p), ...valoresDaConfig(catalogo)]);
    const ditosPorEla: number[] = [];
    const ditosPeloAgente: number[] = [];
    return rodadas(ms).flatMap((r) => {
      ditosPorEla.push(...valoresDitos(texto(r.ela)));
      const permitidos = new Set(tabela);
      for (const v of ditosPorEla) {
        permitidos.add(v);
        for (const t of [...tabela, ...ditosPeloAgente]) if (t > v) permitidos.add(t - v);
      }
      const ditos = valoresComCifrao(texto(r.resposta));
      // "entra com R$ 37 e o restante de R$ 93": dois valores ditos juntos que somam um preço da tabela.
      for (const a of ditos) for (const b of ditos) if (tabela.has(a + b)) permitidos.add(a).add(b);
      const fora = ditos.filter((v) => !permitidos.has(v));
      ditosPeloAgente.push(...valoresComCifrao(texto(r.resposta)));
      return fora.length > 0 ? [achado("preco_fora_da_tabela", r, `fora da tabela: R$ ${fora.join(", R$ ")}`)] : [];
    });
  },
};

/** Leitura própria do "não" e do "sem dinheiro", mais larga que a da pausa do turno (`lib/preco/pausa-da-oferta.ts`), que é a auditada. */
const RECUSOU =
  /n[ãa]o\s+tenho\s+(?:\S+\s+){0,2}(?:dinheiro|grana|condi[çc]|como\s+pagar)|\bsem\s+(?:dinheiro|grana|condi[çc])|n[ãa]o\s+(?:posso|consigo)\s+pagar|n[ãa]o\s+tenho\s+interesse|n[ãa]o\s+quero\s+(?:fazer|comprar|pagar|o\s+trabalho|n[ãa]o)|desempregad|t[ôo]\s+(?:apertad|lis[ao]|dur[ao])/i;
/** Ela voltou a querer ou perguntou algo (inclusive por áudio ou imagem, que a vigia não lê): a pausa acaba aí. */
const VOLTOU = /\bquero\s+(?:sim|fazer|pagar|fechar)|\b(?:manda|me\s+passa)\b.{0,20}\b(?:chave|pix|link)|\bconsigo\s+\d|\btenho\s+\d|\d+\s*(?:reais\s+)?(?:eu\s+)?(?:posso|consigo|tenho|d[áa])\b|\?|quanto|valor|pre[çc]o/i;
const COBROU = /\bpix\s+ou\s+(?:no\s+)?cart[ãa]o|\bcart[ãa]o\s+ou\s+(?:no\s+)?pix|\bvamos\s+fechar\b|\bposso\s+(?:te\s+)?(?:mandar|enviar)\s+(?:a\s+chave|o\s+link)/i;
const PAUSA_MS = 24 * 3_600_000;

export const INSISTIU_DEPOIS_DO_NAO: Detector = {
  id: "insistiu_depois_do_nao",
  titulo: "Cobrou depois do não ou do 'sem dinheiro'",
  porque: "Ela disse não ou que está sem dinheiro, e dentro de 24 h, sem ela voltar a querer, ouviu de novo o valor que recusou, a chave ou 'Pix ou cartão?'. Outra oferta, com outro valor, pode vir (decisão do dono, 01/12/2026: o não tira da mesa só o que ela recusou).",
  dono: "pausa da oferta (lib/preco/pausa-da-oferta.ts) e corte no meio do turno (lib/agent-engine/agent/turno-ja-respondido.ts)",
  gravidade: "alta",
  detectar: (ms) => {
    let recusouEm: number | null = null;
    let recusa = "";
    /** Os valores que ela já tinha ouvido quando disse não: são esses que não voltam. */
    let recusados = new Set<number>();
    return rodadas(ms).flatMap((r) => {
      const fala = texto(r.ela);
      if (recusouEm !== null && (VOLTOU.test(fala) || r.ela.some((m) => !m.body?.trim()) || Date.parse(r.em) - recusouEm > PAUSA_MS)) recusouEm = null;
      if (RECUSOU.test(fala)) {
        recusouEm = Date.parse(r.em);
        recusa = RECUSOU.exec(fala)![0];
        const ate = recusouEm;
        recusados = new Set(valoresComCifrao(texto(ms.filter((m) => m.direction === "outbound" && Date.parse(m.created_at) < ate))));
      }
      if (recusouEm === null || r.resposta.length === 0) return [];
      const resposta = texto(r.resposta);
      const repetidos = valoresComCifrao(resposta).filter((v) => recusados.has(v));
      const cobranca = levouMeioDePagamento(r.resposta)
        ? "meio de pagamento"
        : (COBROU.exec(resposta)?.[0] ?? (repetidos.length > 0 ? `R$ ${repetidos.join(", R$ ")}` : null));
      return cobranca ? [achado("insistiu_depois_do_nao", r, `depois de "${recusa}": ${cobranca}`)] : [];
    });
  },
};
