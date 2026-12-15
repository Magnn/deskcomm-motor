/**
 * CADA ANÚNCIO: O PERÍODO TODO × OS ÚLTIMOS 14 DIAS — o retorno de verdade nas duas janelas, lado a
 * lado, e o que a plataforma diz ter vendido.
 *
 * Por que duas janelas: o período todo diz se o anúncio É bom; os 14 dias dizem se ainda ESTÁ bom. Um
 * anúncio campeão que cansou aparece com o total alto e os 14 dias baixos ("caindo"); um que nunca
 * pagou aparece baixo nas duas ("pausar"). Julgar só por uma das janelas pausa campeão em semana ruim
 * ou mantém anúncio fraco por causa de um bom começo. Medido em 14/12/2026: o A4 tinha 2,6× no total
 * e 1,4× nos 14 dias, com 0 compras em 138 leads desde 11/12.
 *
 * Regras:
 *  - retorno = receita REAL (livro de vendas, coorte de quem entrou pelo anúncio) ÷ gasto;
 *  - abaixo de R$ 50 de gasto e sem compradora nos 14 dias, "pouco dado";
 *  - o retorno da plataforma vai ao lado, nunca no lugar.
 *
 * Tudo aqui é puro.
 */
import type { AnuncioComCompras } from "@/lib/plataformas-de-anuncio/meta/insights";

import { GASTO_MINIMO_PARA_JULGAR_CENTS } from "./resumo-da-conta";
import type { FunilDoAnuncio } from "./resultado-por-anuncio";

export type Sugestao = "manter" | "observar" | "caindo" | "pausar" | "pouco_dado";

/** Abaixo disto, cada R$ 1 volta menos de R$ 1,50: a venda mal paga o anúncio e o atendimento. */
export const RETORNO_FRACO = 1.5;
export const RETORNO_BOM = 2;

export interface Janela {
  gastoCents: number;
  leads: number;
  compradores: number;
  receitaCents: number;
  /** Receita real ÷ gasto. `null` sem gasto. */
  retorno: number | null;
  /** O que a plataforma diz: valor de compra atribuído ÷ gasto. */
  retornoNaPlataforma: number | null;
  comprasNaPlataforma: number;
}

export interface AnuncioComparado {
  adId: string;
  nome: string;
  campanhaId: string | null;
  campanha: string | null;
  veiculacao: string | null;
  total: Janela;
  recente: Janela;
  sugestao: Sugestao;
}

const arred = (n: number) => Math.round(n * 100) / 100;

function janela(meta: AnuncioComCompras | undefined, funil: FunilDoAnuncio | undefined): Janela {
  const gastoCents = meta?.gastoCents ?? 0;
  const receitaCents = funil?.receita_cents ?? 0;
  return {
    gastoCents,
    leads: funil?.leads ?? 0,
    compradores: funil?.compradores ?? 0,
    receitaCents,
    retorno: gastoCents > 0 ? arred(receitaCents / gastoCents) : null,
    retornoNaPlataforma: gastoCents > 0 && meta ? arred(meta.receitaNaPlataformaCents / gastoCents) : null,
    comprasNaPlataforma: meta?.comprasNaPlataforma ?? 0,
  };
}

export function sugestao(total: Janela, recente: Janela): Sugestao {
  if (recente.gastoCents < GASTO_MINIMO_PARA_JULGAR_CENTS && recente.compradores === 0) return "pouco_dado";
  const r14 = recente.retorno ?? 0;
  const rTotal = total.retorno ?? 0;
  if (r14 < RETORNO_FRACO) return rTotal >= RETORNO_FRACO ? "caindo" : "pausar";
  return r14 >= RETORNO_BOM ? "manter" : "observar";
}

const ORDEM: Record<Sugestao, number> = { pausar: 0, caindo: 1, observar: 2, manter: 3, pouco_dado: 4 };

/**
 * Só entram os anúncios que gastaram nos últimos 14 dias: o que não roda há duas semanas não pede
 * decisão. Ordem: o que pede ação primeiro (pausar, caindo), depois por gasto recente.
 */
export function compararAnuncios(entrada: {
  total: AnuncioComCompras[];
  recente: AnuncioComCompras[];
  funilTotal: FunilDoAnuncio[];
  funilRecente: FunilDoAnuncio[];
  veiculacao: Map<string, string>;
}): AnuncioComparado[] {
  const porId = <T extends { adId: string }>(l: T[]) => new Map(l.map((x) => [x.adId, x]));
  const funilPorId = (l: FunilDoAnuncio[]) => new Map(l.filter((f) => f.anuncio).map((f) => [f.anuncio as string, f]));
  const total = porId(entrada.total);
  const fTotal = funilPorId(entrada.funilTotal);
  const fRecente = funilPorId(entrada.funilRecente);

  return entrada.recente
    .filter((a) => a.gastoCents > 0)
    .map((a) => {
      const t = janela(total.get(a.adId) ?? a, fTotal.get(a.adId));
      const r = janela(a, fRecente.get(a.adId));
      return {
        adId: a.adId,
        nome: a.nome ?? fRecente.get(a.adId)?.titulo ?? a.adId,
        campanhaId: a.campanhaId,
        campanha: a.campanha,
        veiculacao: entrada.veiculacao.get(a.adId) ?? null,
        total: t,
        recente: r,
        sugestao: sugestao(t, r),
      };
    })
    .sort((x, y) => ORDEM[x.sugestao] - ORDEM[y.sugestao] || y.recente.gastoCents - x.recente.gastoCents);
}
