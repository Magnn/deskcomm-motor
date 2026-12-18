/**
 * SINAIS DELE — o que ela registra do outro (mandou mensagem, visualizou e não respondeu, sumiu…) e o TERMÔMETRO que
 * esses sinais formam (migration 0990, pedido do dono em 18/12/2026).
 *
 * Por quê: quem entra na área recompra o dobro (13,8% → 25,8%), mas a área só tinha motivo de volta diário para quem já
 * comprou. O que move esta cliente todo dia é o que ELE fez hoje — e é também o melhor momento de a guia aparecer: quando
 * o sinal muda. O termômetro é regra, não IA: instantâneo, sem custo, e o mesmo na tela e no turno do agente.
 *
 * O termômetro não promete nada: lê só o que ela registrou, e diz isso.
 *
 * Puro.
 */

export const TIPOS_DE_SINAL = [
  "mandou_mensagem",
  "respondeu_rapido",
  "ligou",
  "reagiu_ou_curtiu",
  "apareceu",
  "perguntou_de_mim",
  "desbloqueou",
  "sonhei",
  "visualizou_sem_responder",
  "sumiu",
  "vi_com_outra",
  "bloqueou",
] as const;
export type TipoDeSinal = (typeof TIPOS_DE_SINAL)[number];

/** O rótulo (chave do dicionário, em português), o emoji e o peso de cada sinal: + aproxima, − afasta. */
export const SINAL: Readonly<Record<TipoDeSinal, { rotulo: string; emoji: string; peso: number }>> = {
  mandou_mensagem: { rotulo: "Mandou mensagem", emoji: "💬", peso: 3 },
  respondeu_rapido: { rotulo: "Respondeu rápido", emoji: "⚡", peso: 3 },
  ligou: { rotulo: "Ligou", emoji: "📞", peso: 4 },
  reagiu_ou_curtiu: { rotulo: "Curtiu ou reagiu", emoji: "❤️", peso: 1 },
  apareceu: { rotulo: "Apareceu do nada", emoji: "✨", peso: 3 },
  perguntou_de_mim: { rotulo: "Perguntou de mim a alguém", emoji: "👀", peso: 2 },
  desbloqueou: { rotulo: "Desbloqueou", emoji: "🔓", peso: 3 },
  sonhei: { rotulo: "Sonhei com essa pessoa", emoji: "🌙", peso: 0 },
  visualizou_sem_responder: { rotulo: "Visualizou e não respondeu", emoji: "👁️", peso: -2 },
  sumiu: { rotulo: "Sumiu", emoji: "🌫️", peso: -3 },
  vi_com_outra: { rotulo: "Vi com outra pessoa", emoji: "💔", peso: -3 },
  bloqueou: { rotulo: "Bloqueou", emoji: "🚫", peso: -5 },
};

export const ehTipoDeSinal = (v: unknown): v is TipoDeSinal => typeof v === "string" && (TIPOS_DE_SINAL as readonly string[]).includes(v);

export interface SinalRegistrado {
  tipo: TipoDeSinal;
  /** ISO. */
  em: string;
}

export type FaixaDoTermometro = "frio" | "morno" | "aquecendo" | "quente";
export type Tendencia = "subindo" | "estavel" | "caindo";

export interface Termometro {
  /** 0 a 100; 50 = sem sinal nenhum. */
  valor: number;
  faixa: FaixaDoTermometro;
  tendencia: Tendencia;
  /** Quantos sinais entraram na conta (os dos últimos `JANELA_DIAS`). */
  sinais: number;
}

/** Só os sinais destes dias contam; os mais novos pesam mais (meia-vida de `MEIA_VIDA_DIAS`). */
export const JANELA_DIAS = 14;
const MEIA_VIDA_DIAS = 7;
const ESCALA = 7;
const DIA_MS = 86_400_000;

function faixaDe(valor: number): FaixaDoTermometro {
  if (valor >= 75) return "quente";
  if (valor >= 56) return "aquecendo";
  if (valor >= 35) return "morno";
  return "frio";
}

/** O termômetro dos sinais dela, na hora `agora`. Sem sinal: 50, morno, estável. */
export function termometroDosSinais(sinais: readonly SinalRegistrado[], agora: Date): Termometro {
  let soma = 0;
  let recentes = 0;
  let antigos = 0;
  let contados = 0;
  for (const s of sinais) {
    const idadeDias = (agora.getTime() - new Date(s.em).getTime()) / DIA_MS;
    if (!Number.isFinite(idadeDias) || idadeDias < 0 || idadeDias > JANELA_DIAS) continue;
    const peso = SINAL[s.tipo]?.peso ?? 0;
    soma += peso * Math.pow(0.5, idadeDias / MEIA_VIDA_DIAS);
    if (idadeDias <= 3) recentes += peso;
    else antigos += peso;
    contados += 1;
  }
  const valor = Math.round(Math.max(0, Math.min(100, 50 + soma * ESCALA)));
  // A tendência compara os últimos 3 dias com o resto da janela, por dia, para 3 dias não perderem para 11 só pelo tamanho.
  const diferenca = recentes / 3 - antigos / (JANELA_DIAS - 3);
  const tendencia: Tendencia = contados === 0 || Math.abs(diferenca) < 0.5 ? "estavel" : diferenca > 0 ? "subindo" : "caindo";
  return { valor, faixa: faixaDe(valor), tendencia, sinais: contados };
}

/**
 * Os sinais e o termômetro como o AGENTE os lê no turno: curto, com a regra de uso. Vazio sem sinal na janela.
 * `rotulo` traduz o tipo para o texto do dicionário em português (o turno é em português).
 */
export function blocoDosSinais(sinais: readonly SinalRegistrado[], agora: Date): string {
  const t = termometroDosSinais(sinais, agora);
  if (t.sinais === 0) return "";
  const lista = sinais
    .filter((s) => (agora.getTime() - new Date(s.em).getTime()) / DIA_MS <= JANELA_DIAS)
    .slice(0, 8)
    .map((s) => {
      const dias = Math.floor((agora.getTime() - new Date(s.em).getTime()) / DIA_MS);
      return `${SINAL[s.tipo].rotulo} (${dias === 0 ? "hoje" : dias === 1 ? "ontem" : `há ${dias} dias`})`;
    });
  return [
    "",
    "",
    "SINAIS QUE ELA REGISTROU NO APP (o que a outra pessoa fez, segundo ela)",
    `- ${lista.join("; ")}.`,
    `- Termômetro dos sinais: ${t.valor}/100 (${t.faixa}, ${t.tendencia}).`,
    "- Use para mostrar que você acompanha a vida dela (\"vi que ele te ligou ontem\"). Não prometa resultado e não trate o termômetro como previsão. Se o sinal esquentou, é um bom momento para o trabalho que serve a ela; se esfriou, acolha antes de qualquer oferta.",
  ].join("\n");
}
