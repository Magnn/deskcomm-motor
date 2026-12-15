/**
 * O COPILOTO (docs/features/piloto-de-trafego.md, fase 2): o piloto PROPÕE e a pessoa aprova; só então a conta muda.
 * Aqui moram as regras puras — quando o copiloto pode ser ligado, as travas que seguram uma proposta antes de ela
 * chegar à pessoa, e o que dá para desfazer.
 *
 *  - Liberação: só com a taxa de acerto MEDIDA (decisões reais julgadas pelos 7 dias seguintes), nunca prometida.
 *  - Trava de assentamento: objeto mexido nas últimas 72 h (por qualquer um) não recebe proposta de verba — o
 *    algoritmo da Meta ainda está reaprendendo e a leitura seria do passado.
 *  - Teto diário: a soma dos orçamentos das campanhas ligadas não passa do teto que o dono definiu.
 *  - Memória do dono: o que ele recusou (mesmo objeto, mesma ação) não volta por 7 dias, e a proposta diz por quê.
 */
import type { Acerto } from "./avaliacao";
import { PASSO_DE_ORCAMENTO, type AcaoDoPiloto, type DecisaoDoPiloto } from "./decisoes";

export const ACERTO_MINIMO = { avaliadas: 10, taxa: 0.7 } as const;
export const HORAS_DE_ASSENTAMENTO = 72;
export const DIAS_DE_MEMORIA_DA_RECUSA = 7;
export const HORAS_PARA_DESFAZER = 24;
/** O que a aprovação executa na conta. Trocar criativo é do laboratório; avisar não muda nada. */
export const EXECUTAVEIS: readonly AcaoDoPiloto[] = ["subir_orcamento", "baixar_orcamento", "pausar_anuncio"];
/** Desfazer só o que tem volta limpa: baixar e voltar seria subir mais de 20% de uma vez (trava da Meta). */
export const DESFAZIVEIS: readonly AcaoDoPiloto[] = ["subir_orcamento", "pausar_anuncio"];

const H = 3_600_000;
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function copilotoLiberado(a: Acerto): { liberado: boolean; frase: string } {
  const taxa = a.avaliadas > 0 ? a.acertos / a.avaliadas : 0;
  const liberado = a.avaliadas >= ACERTO_MINIMO.avaliadas && taxa >= ACERTO_MINIMO.taxa;
  const frase = liberado
    ? `Liberado: ${a.acertos} de ${a.avaliadas} decisões julgadas se confirmaram (${Math.round(taxa * 100)}%).`
    : `O copiloto libera com ${ACERTO_MINIMO.avaliadas} decisões julgadas e ${ACERTO_MINIMO.taxa * 100}% de acerto. Hoje: ${a.acertos} de ${a.avaliadas}.`;
  return { liberado, frase };
}

export interface RecusaDoDono {
  objetoId: string;
  acao: string;
  recusadaEm: string;
  motivo: string | null;
}

export function aplicarTravas(
  decisoes: readonly DecisaoDoPiloto[],
  e: {
    agora: Date;
    /** Quando cada objeto foi mexido pela última vez (linha do tempo da conta). */
    ultimaMudanca: ReadonlyMap<string, string>;
    recusas: readonly RecusaDoDono[];
    tetoDiarioCents: number | null;
    /** Soma dos orçamentos diários das campanhas ligadas. */
    orcamentoLigadoCents: number;
  },
): { decisoes: DecisaoDoPiloto[]; seguradas: string[] } {
  const ficam: DecisaoDoPiloto[] = [];
  const seguradas: string[] = [];
  let somaComSubidas = e.orcamentoLigadoCents;
  for (const d of decisoes) {
    const recusa = e.recusas.find(
      (r) => r.objetoId === d.objetoId && r.acao === d.acao && e.agora.getTime() - new Date(r.recusadaEm).getTime() < DIAS_DE_MEMORIA_DA_RECUSA * 24 * H,
    );
    if (recusa) {
      const quando = new Date(recusa.recusadaEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
      seguradas.push(`Não proponho de novo para ${d.objetoNome}: você recusou em ${quando}${recusa.motivo ? ` ("${recusa.motivo}")` : ""}.`);
      continue;
    }
    const verba = d.acao === "subir_orcamento" || d.acao === "baixar_orcamento";
    const mexida = e.ultimaMudanca.get(d.objetoId);
    const horas = mexida ? (e.agora.getTime() - new Date(mexida).getTime()) / H : Infinity;
    if (verba && horas < HORAS_DE_ASSENTAMENTO) {
      seguradas.push(`Espero para mexer na verba de ${d.objetoNome}: mudou há ${Math.floor(horas)} h, e a Meta leva ${HORAS_DE_ASSENTAMENTO} h para reaprender.`);
      continue;
    }
    if (d.acao === "subir_orcamento" && e.tetoDiarioCents !== null) {
      const atual = typeof d.numeros.orcamento_diario_cents === "number" ? d.numeros.orcamento_diario_cents : 0;
      const passo = Math.round(atual * PASSO_DE_ORCAMENTO);
      if (somaComSubidas + passo > e.tetoDiarioCents) {
        seguradas.push(`Não subo ${d.objetoNome}: passaria do teto diário de ${reais(e.tetoDiarioCents)} (as campanhas ligadas já somam ${reais(somaComSubidas)}).`);
        continue;
      }
      somaComSubidas += passo;
    }
    ficam.push(d);
  }
  return { decisoes: ficam, seguradas };
}

export function podeDesfazer(acao: string, executadaEm: string | null, desfeitaEm: string | null, agora: Date): boolean {
  if (!executadaEm || desfeitaEm) return false;
  return (DESFAZIVEIS as readonly string[]).includes(acao) && agora.getTime() - new Date(executadaEm).getTime() < HORAS_PARA_DESFAZER * H;
}
