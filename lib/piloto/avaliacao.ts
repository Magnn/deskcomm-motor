/**
 * O PILOTO SE CONFERE — cada decisão é julgada pelos 7 dias que vieram depois dela
 * (docs/features/piloto-de-trafego.md §8). É o laço de retorno: o modo copiloto só deve ser
 * oferecido com a taxa de acerto medida, nunca prometida. Puro.
 *
 * O que é "acertar", por ação, olhando o retorno REAL dos 7 dias seguintes:
 *  - pausar anúncio / trocar criativo: o anúncio seguiu fraco (< 1,5×) — a decisão evitava perda;
 *  - subir orçamento: a campanha seguiu boa (≥ 2×);
 *  - baixar orçamento: a campanha seguiu fraca (< 1,5×).
 * Sem gasto suficiente depois (o anúncio foi pausado por alguém, a campanha parou), não há como
 * julgar: a decisão fica avaliada, sem veredito.
 */
import { RETORNO_BOM, RETORNO_FRACO } from "@/lib/anuncio/comparacao-por-anuncio";

import type { AcaoDoPiloto } from "./decisoes";

export interface ResultadoDepois {
  gastoCents: number;
  receitaCents: number;
}

/** Abaixo disto em 7 dias, o retorno é ruído. */
export const GASTO_MINIMO_PARA_AVALIAR_CENTS = 2000;
export const DIAS_DE_AVALIACAO = 7;

export function avaliar(acao: AcaoDoPiloto | string, depois: ResultadoDepois | null): boolean | null {
  if (!depois || depois.gastoCents < GASTO_MINIMO_PARA_AVALIAR_CENTS) return null;
  const r = depois.receitaCents / depois.gastoCents;
  switch (acao) {
    case "pausar_anuncio":
    case "trocar_criativo":
    case "baixar_orcamento":
      return r < RETORNO_FRACO;
    case "subir_orcamento":
      return r >= RETORNO_BOM;
    default:
      return null;
  }
}

/**
 * Quanto a decisão teria mudado o saldo (receita − gasto) nos 7 dias seguintes. ESTIMATIVA: supõe que
 * o retorno não muda com o orçamento — subir 20% traria 20% a mais do mesmo saldo. Pausar troca o saldo
 * do anúncio por zero. Trocar criativo e avisar não têm efeito estimável.
 */
export function impactoEstimadoCents(acao: AcaoDoPiloto | string, depois: ResultadoDepois | null): number {
  if (!depois) return 0;
  const saldo = depois.receitaCents - depois.gastoCents;
  switch (acao) {
    case "pausar_anuncio":
      return -saldo;
    case "subir_orcamento":
      return Math.round(0.2 * saldo);
    case "baixar_orcamento":
      return Math.round(-0.2 * saldo);
    default:
      return 0;
  }
}

export interface Acerto {
  avaliadas: number;
  acertos: number;
}

export function taxaDeAcerto(vereditos: readonly (boolean | null)[]): Acerto {
  const julgados = vereditos.filter((v): v is boolean => v !== null);
  return { avaliadas: julgados.length, acertos: julgados.filter(Boolean).length };
}

export function fraseDoAcerto(a: Acerto): string | null {
  if (a.avaliadas === 0) return null;
  return `Das ${a.avaliadas} decisões já julgadas pelos 7 dias seguintes, ${a.acertos} se confirmaram (${Math.round((100 * a.acertos) / a.avaliadas)}%).`;
}
