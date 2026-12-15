/**
 * Lê e monta a comparação por anúncio de uma conta (período todo × últimos 14 dias até ontem, no fuso
 * da organização). Um lugar só para a tela (`/api/v1/ads/meta/anuncios-comparados`) e para o piloto
 * de tráfego (`/api/v1/cron/piloto-de-trafego`): os dois têm de ver os mesmos números.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerAnunciosComCompras, lerVeiculacaoDosAnuncios } from "@/lib/plataformas-de-anuncio/meta/insights";
import type { ResultadoDeLeitura } from "@/lib/plataformas-de-anuncio/types";
import { diaNoFuso } from "@/lib/resultado/periodo";

import { compararAnuncios, type AnuncioComparado } from "./comparacao-por-anuncio";
import type { FunilDoAnuncio } from "./resultado-por-anuncio";

const DIA_MS = 24 * 60 * 60 * 1000;
export const DIAS_RECENTES = 14;
/** Antes de qualquer contato possível: o funil do "período todo" começa aqui. */
const INICIO_DE_TUDO = "2000-01-01T00:00:00Z";

export interface ComparacaoDaConta {
  anuncios: AnuncioComparado[];
  recente: { from: string; to: string };
}

export async function lerComparacaoDaConta(
  admin: SupabaseClient,
  e: { org: string; token: string; contaId: string; fuso: string; agora?: number },
): Promise<ResultadoDeLeitura<ComparacaoDaConta> | { ok: false; falha: "funil"; detalhe: string }> {
  // 14 dias inteiros até ontem: o dia corrente está incompleto e a plataforma ainda o reprocessa.
  const agora = e.agora ?? Date.now();
  const ate = diaNoFuso(new Date(agora - DIA_MS), e.fuso);
  const de = diaNoFuso(new Date(agora - DIAS_RECENTES * DIA_MS), e.fuso);

  const funilDo = async (inicio: string) => {
    const { data, error } = await admin.rpc("fn_resultado_por_anuncio", {
      p_org: e.org,
      p_de: inicio,
      // Folga de um dia cobre qualquer fuso, como em `resultado-por-anuncio`.
      p_ate: new Date(new Date(`${ate}T00:00:00Z`).getTime() + 2 * DIA_MS).toISOString(),
    });
    return error ? null : ((data ?? []) as unknown as FunilDoAnuncio[]);
  };

  const [recente, funilTotal, funilRecente] = await Promise.all([
    lerAnunciosComCompras(e.token, e.contaId, { de, ate }),
    funilDo(INICIO_DE_TUDO),
    funilDo(new Date(`${de}T00:00:00Z`).toISOString()),
  ]);
  if (!recente.ok) return recente;
  if (funilTotal === null || funilRecente === null) return { ok: false, falha: "funil", detalhe: "fn_resultado_por_anuncio" };

  // O período todo só dos que rodaram: a conta inteira passa de 500 anúncios (medido em 15/12/2026).
  const rodaram = recente.dados.filter((a) => a.gastoCents > 0).map((a) => a.adId);
  const [total, veiculacao] = await Promise.all([
    lerAnunciosComCompras(e.token, e.contaId, "maximo", rodaram),
    lerVeiculacaoDosAnuncios(e.token, e.contaId, rodaram),
  ]);
  if (!total.ok) return total;

  return {
    ok: true,
    dados: {
      anuncios: compararAnuncios({ total: total.dados, recente: recente.dados, funilTotal, funilRecente, veiculacao }),
      recente: { from: de, to: ate },
    },
  };
}
