/**
 * A PRIMEIRA SEMANA na área (20/12/2026): um passo novo por dia de visita, guiado pela guia — o caso do Headspace
 * (o começo guiado dobrou quem começa; quem passa da 2ª semana assina 5×). Medido em 30 dias: quase ninguém passava da
 * carta (69 perfis, 28 sinais, 5 diários, 3 perguntas à mesa, 2 avisos em 111 pessoas) — as peças existiam, faltava
 * o fio entre elas.
 *
 * Conta DIAS DE VISITA, não dias do calendário: faltar um dia não perde nada (a folga do Duolingo). Cada passo é o que já
 * existe e já deixa registro; o que a empresa não ligou (ou o que pede compra, como a vela sem o plano) sai da lista,
 * para a jornada nunca empurrar uma venda disfarçada de tarefa. Passado o último dia, some — sem cobrança. Pura.
 */
export const PASSOS_DA_SEMANA = ["carta", "aviso", "diario", "sinais", "mesa", "vela", "conversa"] as const;
export type PassoDaSemana = (typeof PASSOS_DA_SEMANA)[number];

export interface PrimeiraSemana {
  /** O dia da jornada (1…total): o número de dias distintos em que ela entrou. */
  dia: number;
  total: number;
  passos: Array<{ passo: PassoDaSemana; feito: boolean }>;
  /** O passo do dia de hoje. */
  deHoje: { passo: PassoDaSemana; feito: boolean };
  /** O passo que abre amanhã; `null` no último dia. */
  amanha: PassoDaSemana | null;
  completa: boolean;
}

/** A jornada de hoje, ou `null` quando não há passo ligado ou ela já passou do último dia. */
export function primeiraSemana(p: {
  diasDeVisita: number;
  disponiveis: Readonly<Record<PassoDaSemana, boolean>>;
  feitos: Readonly<Partial<Record<PassoDaSemana, boolean>>>;
}): PrimeiraSemana | null {
  const passos = PASSOS_DA_SEMANA.filter((s) => p.disponiveis[s]).map((s) => ({ passo: s, feito: p.feitos[s] === true }));
  const dia = Math.max(1, Math.floor(p.diasDeVisita));
  if (passos.length === 0 || dia > passos.length) return null;
  return {
    dia,
    total: passos.length,
    passos,
    deHoje: passos[dia - 1]!,
    amanha: passos[dia]?.passo ?? null,
    completa: passos.every((s) => s.feito),
  };
}
