/**
 * A CURVA DE RETENÇÃO DOS VÍDEOS (20/12/2026): quanto de quem deu play ainda assiste em cada segundo, por
 * anúncio, contra a média da conta. A pergunta que responde é "em que segundo este vídeo perde as pessoas?";
 * na Cigana, todo vídeo perdia ~60% até o 2º segundo, ou seja, o gancho, não o meio.
 *
 * Só os 16 primeiros pontos (0 a 15 s, um por segundo). shortcut: a Meta devolve 22 pontos, mas o que os 6
 * últimos cobrem não está documentado; mostrar só quando alguém conferir os intervalos na Meta.
 */
import type { LinhaDeRetencaoCrua } from "@/lib/plataformas-de-anuncio/meta/insights";

export const SEGUNDOS_DA_CURVA = 16;
/** Abaixo disso, a curva é ruído: 12 plays fazem um vídeo "segurar 42%" no 4º segundo. */
export const PLAYS_MINIMOS = 100;

export interface CurvaDoAnuncio {
  adId: string;
  nome: string;
  gasto: number;
  plays: number;
  /** % de quem deu play que ainda assiste em 0, 1, …, 15 s. */
  curva: number[];
  /** Pouco play: aparece, mas não entra na média nem recebe o veredito. */
  poucoDado: boolean;
}

export interface QuedaDoAnuncio {
  /** O segundo em que o vídeo mais fica abaixo da média da conta (em pontos percentuais). */
  segundo: number;
  pontosAbaixo: number;
}

export function lerCurvas(linhas: readonly LinhaDeRetencaoCrua[]): CurvaDoAnuncio[] {
  const curvas: CurvaDoAnuncio[] = [];
  for (const l of linhas) {
    const pontos = l.video_play_curve_actions?.[0]?.value;
    if (!l.ad_id || !Array.isArray(pontos) || pontos.length < SEGUNDOS_DA_CURVA) continue;
    const plays = Number(l.video_play_actions?.[0]?.value ?? 0) || 0;
    curvas.push({
      adId: l.ad_id,
      nome: l.ad_name ?? l.ad_id,
      gasto: Number(l.spend ?? 0) || 0,
      plays,
      curva: pontos.slice(0, SEGUNDOS_DA_CURVA).map((v) => Math.max(0, Math.min(100, Number(v) || 0))),
      poucoDado: plays < PLAYS_MINIMOS,
    });
  }
  return curvas.sort((a, b) => b.gasto - a.gasto);
}

/** A média da conta, segundo a segundo, pesada pelos plays: o vídeo que rodou mais conta mais. */
export function mediaDaConta(curvas: readonly CurvaDoAnuncio[]): number[] | null {
  const validas = curvas.filter((c) => !c.poucoDado);
  const total = validas.reduce((s, c) => s + c.plays, 0);
  if (total === 0) return null;
  return Array.from({ length: SEGUNDOS_DA_CURVA }, (_, i) =>
    Math.round(validas.reduce((s, c) => s + (c.curva[i] ?? 0) * c.plays, 0) / total),
  );
}

/** Onde o vídeo perde gente além do normal da conta; `null` quando ele segura igual ou melhor em todo ponto. */
export function quedaContraAMedia(curva: readonly number[], media: readonly number[]): QuedaDoAnuncio | null {
  let pior: QuedaDoAnuncio | null = null;
  for (let s = 1; s < SEGUNDOS_DA_CURVA; s++) {
    const abaixo = (media[s] ?? 0) - (curva[s] ?? 0);
    if (abaixo >= 3 && (!pior || abaixo > pior.pontosAbaixo)) pior = { segundo: s, pontosAbaixo: abaixo };
  }
  return pior;
}
