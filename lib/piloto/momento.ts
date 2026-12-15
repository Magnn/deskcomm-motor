/**
 * O MOMENTO DO DINHEIRO E A CAPACIDADE (docs/features/piloto-de-trafego.md, fase 3): antes de mexer em verba, o piloto
 * pergunta (a) se hoje é dia de a clientela ter dinheiro e (b) se o atendimento aguenta mais conversas.
 *
 * (a) vem do LIVRO DE VENDAS da própria organização, não de calendário fixo: a receita de cada dia da semana e de cada
 * dia do mês nos últimos 91 dias, contra a média. Na Cigana o dia do pagamento (INSS, Bolsa Família) aparece sozinho
 * nos dias 3–10; numa clínica aparece outra coisa. (b) é o orçamento de leads dos números do rodízio
 * (`lib/anuncio/capacidade-de-hoje.ts`) contra o ritmo de leads dos anúncios nos 14 dias.
 *
 * Só SEGURA decisão (nunca cria uma): subir verba em dia fraco ou com os números cheios; baixar verba em dia forte.
 * Pura.
 */
import type { CapacidadeDeHoje } from "@/lib/anuncio/capacidade-de-hoje";

import { PASSO_DE_ORCAMENTO, type DecisaoDoPiloto } from "./decisoes";

export const DIAS_DO_CALENDARIO = 91;
/** Menos que isto de histórico com venda, o calendário é ruído. */
const DIAS_MINIMOS = 56;
const FORTE = 1.2;
const FRACO = 0.8;
const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export interface ForcaDosDias {
  /** Receita média de cada dia da semana (0 = domingo) ÷ a média de todos os dias. */
  semana: number[];
  /** O mesmo por dia do mês (índice 0 = dia 1); `null` com menos de 2 ocorrências no período. */
  mes: (number | null)[];
  dias: number;
}

const DIA_MS = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** `vendas`: receita por dia (YYYY-MM-DD no fuso da organização). Dias sem venda contam como zero. */
export function forcaDosDias(vendas: ReadonlyMap<string, number>, de: string, ate: string): ForcaDosDias | null {
  const ini = Date.parse(`${de}T00:00:00Z`);
  const fim = Date.parse(`${ate}T00:00:00Z`);
  const dias = Math.round((fim - ini) / DIA_MS) + 1;
  if (!(dias >= DIAS_MINIMOS)) return null;
  const somaS = Array(7).fill(0), nS = Array(7).fill(0);
  const somaM = Array(31).fill(0), nM = Array(31).fill(0);
  let total = 0;
  for (let t = ini; t <= fim; t += DIA_MS) {
    const d = new Date(t);
    const v = vendas.get(d.toISOString().slice(0, 10)) ?? 0;
    total += v;
    somaS[d.getUTCDay()] += v;
    nS[d.getUTCDay()] += 1;
    somaM[d.getUTCDate() - 1] += v;
    nM[d.getUTCDate() - 1] += 1;
  }
  if (total <= 0) return null;
  const media = total / dias;
  return {
    semana: somaS.map((s, i) => r2(s / nS[i] / media)),
    mes: somaM.map((s, i) => (nM[i] >= 2 ? r2(s / nM[i] / media) : null)),
    dias,
  };
}

export interface Momento {
  tipo: "forte" | "fraco" | "comum";
  /** Quanto o dia costuma faturar contra a média (1 = na média). */
  indice: number;
  frase: string;
}

const pct = (i: number) => `${i >= 1 ? "+" : "−"}${Math.round(Math.abs(i - 1) * 100)}%`;

export function momentoDoDia(f: ForcaDosDias, dia: string): Momento {
  const d = new Date(`${dia}T00:00:00Z`);
  const semana = f.semana[d.getUTCDay()] ?? 1;
  const mes = f.mes[d.getUTCDate() - 1] ?? 1;
  // As duas forças se somam: um sábado no dia do pagamento é sábado E dia do pagamento.
  const indice = r2(semana * mes);
  const tipo = indice >= FORTE ? "forte" : indice <= FRACO ? "fraco" : "comum";
  const frase =
    `Hoje (${SEMANA[d.getUTCDay()]}, dia ${d.getUTCDate()}) costuma faturar ${pct(indice)} contra a média ` +
    `(${SEMANA[d.getUTCDay()]}: ${pct(semana)}; dia ${d.getUTCDate()} do mês: ${pct(mes)}; últimos ${f.dias} dias do livro de vendas).`;
  return { tipo, indice, frase };
}

/** Os números aguentam o ritmo de leads com 20% a mais de verba? `null` quando não há teto configurado. */
export function capacidadeAguenta(cap: CapacidadeDeHoje | null, leadsPorDia: number): { aguenta: boolean; frase: string } | null {
  if (!cap) return null;
  if (cap.numeros === 0) return { aguenta: false, frase: "Nenhum número de WhatsApp no rodízio: verba nova vira conversa que ninguém atende." };
  if (cap.orcamento === null) return null;
  const depois = Math.ceil(leadsPorDia * (1 + PASSO_DE_ORCAMENTO));
  const frase = `Os ${cap.numeros} números aguentam ${cap.orcamento} conversas novas por dia; os anúncios trazem ~${Math.round(leadsPorDia)} (com +20% de verba, ~${depois}).`;
  return { aguenta: depois <= cap.orcamento, frase };
}

/** Segura as decisões de verba que o momento ou a capacidade desaconselham. Devolve as que ficam e o porquê das seguradas. */
export function aplicarMomento(
  decisoes: readonly DecisaoDoPiloto[],
  e: { momento: Momento | null; capacidade: { aguenta: boolean; frase: string } | null },
): { decisoes: DecisaoDoPiloto[]; seguradas: string[] } {
  const ficam: DecisaoDoPiloto[] = [];
  const seguradas: string[] = [];
  for (const d of decisoes) {
    if (d.acao === "subir_orcamento" && e.capacidade && !e.capacidade.aguenta) {
      seguradas.push(`Não subo o orçamento de ${d.objetoNome}: o atendimento não aguenta. ${e.capacidade.frase}`);
    } else if (d.acao === "subir_orcamento" && e.momento?.tipo === "fraco") {
      seguradas.push(`Não subo o orçamento de ${d.objetoNome} hoje: o dia costuma ser fraco (${pct(e.momento.indice)}). Fica para um dia melhor.`);
    } else if (d.acao === "baixar_orcamento" && e.momento?.tipo === "forte") {
      seguradas.push(`Não baixo o orçamento de ${d.objetoNome} hoje: o dia costuma ser forte (${pct(e.momento.indice)}). Volto a olhar amanhã.`);
    } else {
      ficam.push(e.momento?.tipo === "forte" && d.acao === "subir_orcamento" ? { ...d, motivo: `${d.motivo} E hoje costuma ser forte (${pct(e.momento.indice)}).` } : d);
    }
  }
  return { decisoes: ficam, seguradas };
}
