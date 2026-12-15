/**
 * AS DECISÕES DO PILOTO — o que um gestor faria hoje com a conta, pela receita REAL.
 * Regra em docs/features/piloto-de-trafego.md §5; travas em §6. Determinística e pura: dinheiro só
 * se move por regra que dá para reproduzir no histórico.
 *
 * Na fase 1 (modo sombra) nenhuma decisão é executada: elas são guardadas e avaliadas 7 dias depois.
 */
import { RETORNO_BOM, RETORNO_FRACO, type AnuncioComparado } from "@/lib/anuncio/comparacao-por-anuncio";
import { GASTO_MINIMO_PARA_JULGAR_CENTS } from "@/lib/anuncio/resumo-da-conta";

export type AcaoDoPiloto =
  | "pausar_anuncio"
  | "trocar_criativo"
  | "subir_orcamento"
  | "baixar_orcamento"
  | "avisar_campanha_boa_parada";

export interface CampanhaDoPiloto {
  id: string;
  nome: string;
  ativa: boolean;
  /** Orçamento diário da campanha. `null` quando o orçamento mora no conjunto. */
  orcamentoDiarioCents: number | null;
  /** Desde quando está pausada, pela linha do tempo. `null` se ativa ou sem registro. */
  pausadaDesde: string | null;
}

export interface DecisaoDoPiloto {
  objetoTipo: "anuncio" | "campanha";
  objetoId: string;
  objetoNome: string;
  acao: AcaoDoPiloto;
  motivo: string;
  numeros: Record<string, number | string | null>;
}

/** Um passo de orçamento por dia, no máximo (trava 1). */
export const PASSO_DE_ORCAMENTO = 0.2;
/** Antes disto, a pausa pode ser uma parada rápida de quem opera. */
const HORAS_PARA_AVISAR_PAUSA = 6;

const vezes = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×`);
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** O anúncio está ligado nele mesmo (a campanha ou o conjunto podem estar parados). */
const anuncioLigado = (v: string | null) => v === null || v === "ACTIVE" || v === "CAMPAIGN_PAUSED" || v === "ADSET_PAUSED";

interface SomaDaCampanha {
  gastoCents: number;
  receitaCents: number;
  compradores: number;
  retornoNaPlataformaCents: number;
}

export function somarPorCampanha(anuncios: readonly AnuncioComparado[]): Map<string, SomaDaCampanha> {
  const m = new Map<string, SomaDaCampanha>();
  for (const a of anuncios) {
    if (!a.campanhaId) continue;
    const s = m.get(a.campanhaId) ?? { gastoCents: 0, receitaCents: 0, compradores: 0, retornoNaPlataformaCents: 0 };
    s.gastoCents += a.recente.gastoCents;
    s.receitaCents += a.recente.receitaCents;
    s.compradores += a.recente.compradores;
    s.retornoNaPlataformaCents += Math.round((a.recente.retornoNaPlataforma ?? 0) * a.recente.gastoCents);
    m.set(a.campanhaId, s);
  }
  return m;
}

export function decidir(entrada: {
  anuncios: readonly AnuncioComparado[];
  campanhas: readonly CampanhaDoPiloto[];
  agora: Date;
}): DecisaoDoPiloto[] {
  const decisoes: DecisaoDoPiloto[] = [];

  // Anúncios. Trava 4: nunca deixar uma campanha sem anúncio que venda — só pausa se sobra outro
  // anúncio ligado na mesma campanha que não esteja também para pausar.
  const ligados = entrada.anuncios.filter((a) => anuncioLigado(a.veiculacao));
  const paraPausar = new Set(ligados.filter((a) => a.sugestao === "pausar").map((a) => a.adId));
  for (const a of ligados) {
    const numeros = {
      retorno_total: a.total.retorno,
      retorno_14d: a.recente.retorno,
      retorno_meta_14d: a.recente.retornoNaPlataforma,
      gasto_14d_cents: a.recente.gastoCents,
      compradoras_14d: a.recente.compradores,
    };
    if (a.sugestao === "pausar") {
      const sobra = ligados.some((o) => o.adId !== a.adId && o.campanhaId === a.campanhaId && !paraPausar.has(o.adId));
      if (!sobra) continue;
      decisoes.push({
        objetoTipo: "anuncio", objetoId: a.adId, objetoNome: a.nome, acao: "pausar_anuncio", numeros,
        motivo: `Fraco no período todo (${vezes(a.total.retorno)}) e nos 14 dias (${vezes(a.recente.retorno)}, ${reais(a.recente.gastoCents)} gastos).`,
      });
    } else if (a.sugestao === "caindo") {
      decisoes.push({
        objetoTipo: "anuncio", objetoId: a.adId, objetoNome: a.nome, acao: "trocar_criativo", numeros,
        motivo: `Era bom no período todo (${vezes(a.total.retorno)}) e caiu para ${vezes(a.recente.retorno)} nos 14 dias: variação nova antes de pausar.`,
      });
    }
  }

  // Campanhas, pela soma dos anúncios nos 14 dias.
  const somas = somarPorCampanha(entrada.anuncios);
  for (const c of entrada.campanhas) {
    const s = somas.get(c.id);
    if (!s || s.gastoCents < GASTO_MINIMO_PARA_JULGAR_CENTS) continue;
    const retorno = Math.round((s.receitaCents / s.gastoCents) * 100) / 100;
    const numeros = {
      retorno_14d: retorno,
      retorno_meta_14d: Math.round((s.retornoNaPlataformaCents / s.gastoCents) * 100) / 100,
      gasto_14d_cents: s.gastoCents,
      receita_14d_cents: s.receitaCents,
      compradoras_14d: s.compradores,
      orcamento_diario_cents: c.orcamentoDiarioCents,
    };
    if (!c.ativa) {
      const horas = c.pausadaDesde ? (entrada.agora.getTime() - new Date(c.pausadaDesde).getTime()) / 3_600_000 : null;
      if (retorno >= RETORNO_BOM && (horas === null || horas >= HORAS_PARA_AVISAR_PAUSA)) {
        decisoes.push({
          objetoTipo: "campanha", objetoId: c.id, objetoNome: c.nome, acao: "avisar_campanha_boa_parada",
          numeros: { ...numeros, pausada_desde: c.pausadaDesde },
          motivo: `Devolveu ${vezes(retorno)} nos 14 dias e está parada${horas !== null ? ` há ${Math.floor(horas)} h` : ""}: sem ela, não entram conversas novas.`,
        });
      }
      continue;
    }
    if (c.orcamentoDiarioCents === null) continue;
    const passo = Math.round(c.orcamentoDiarioCents * PASSO_DE_ORCAMENTO);
    if (retorno >= RETORNO_BOM) {
      decisoes.push({
        objetoTipo: "campanha", objetoId: c.id, objetoNome: c.nome, acao: "subir_orcamento",
        numeros: { ...numeros, orcamento_novo_cents: c.orcamentoDiarioCents + passo },
        motivo: `Devolveu ${vezes(retorno)} nos 14 dias: ${reais(c.orcamentoDiarioCents)} → ${reais(c.orcamentoDiarioCents + passo)} por dia.`,
      });
    } else if (retorno < RETORNO_FRACO) {
      decisoes.push({
        objetoTipo: "campanha", objetoId: c.id, objetoNome: c.nome, acao: "baixar_orcamento",
        numeros: { ...numeros, orcamento_novo_cents: c.orcamentoDiarioCents - passo },
        motivo: `Devolveu só ${vezes(retorno)} nos 14 dias: ${reais(c.orcamentoDiarioCents)} → ${reais(c.orcamentoDiarioCents - passo)} por dia.`,
      });
    }
  }

  return decisoes;
}
