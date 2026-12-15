/**
 * QUANTO CUSTOU TRAZER ESTA PESSOA e QUANTO ELA DEU DE LUCRO, para o resumo no painel da conversa.
 *
 * O custo de aquisição é uma ESTIMATIVA, e a tela diz isso: a plataforma não cobra por pessoa. A conta é o
 * custo por lead do anúncio que a trouxe na semana em que ela entrou — o gasto do anúncio nos 7 dias que
 * terminam no dia da entrada, dividido pelos contatos que o mesmo anúncio trouxe nesses dias.
 *
 * Lucro = faturamento − aquisição − IA, em reais. A IA é cobrada em dólar e convertida pela PTAX do dia
 * (`lib/resultado/cotacao-do-dolar.ts`); gasto de anúncio em outra moeda não é convertido. O que não dá
 * para converter NÃO entra como zero: o lucro sai marcado como incompleto e a tela diz o que faltou.
 */
import type pg from "pg";

import { diaNoFuso } from "@/lib/resultado/periodo";

const DIA_MS = 86_400_000;
export const DIAS_DA_JANELA = 7;

/** Os dias (no fuso da organização) da semana que termina no dia em que ela entrou. Pura. */
export function janelaDaEntrada(entrouEm: string, fuso: string): { de: string; ate: string } {
  const entrada = new Date(entrouEm);
  return { de: diaNoFuso(new Date(entrada.getTime() - (DIAS_DA_JANELA - 1) * DIA_MS), fuso), ate: diaNoFuso(entrada, fuso) };
}

/** Quantos contatos o anúncio trouxe na janela (pelo id do clique ou pelo `utm_term` do site). */
export async function leadsDoAnuncioNaJanela(
  pool: pg.Pool,
  orgId: string,
  anuncioId: string,
  de: string,
  ate: string,
  fuso: string,
): Promise<number> {
  const { rows } = await pool.query<{ n: string }>(
    `select count(*) as n from contacts
      where organization_id = $1
        and (source_metadata->>'ad_id' = $2 or source_metadata->>'utm_term' = $2)
        and (created_at at time zone $5)::date between $3::date and $4::date`,
    [orgId, anuncioId, de, ate, fuso],
  );
  return Number(rows[0]?.n ?? 0);
}

export interface Lucro {
  lucro_cents: number;
  /** Faltou descontar algo que não deu para medir ou converter (o anúncio ou a IA). */
  incompleto: boolean;
  aquisicao_cents: number | null;
  ia_cents: number | null;
}

export function lucroDaCliente(e: {
  faturamentoCents: number;
  /** O custo por lead do anúncio, na moeda da conta; `null` = não veio de anúncio ou não foi lido. */
  aquisicao: { cents: number; moeda: string | null } | null;
  /** Ela veio de anúncio? Sem anúncio, aquisição zero é zero de verdade. */
  veioDeAnuncio: boolean;
  iaUsdCents: number | null;
  /** Reais por dólar. */
  cotacao: number | null;
}): Lucro {
  const aquisicao = e.aquisicao && (e.aquisicao.moeda ?? "BRL") === "BRL" ? e.aquisicao.cents : e.veioDeAnuncio ? null : 0;
  const ia = e.iaUsdCents === null ? null : e.iaUsdCents === 0 ? 0 : e.cotacao ? Math.round(e.iaUsdCents * e.cotacao) : null;
  return {
    lucro_cents: e.faturamentoCents - (aquisicao ?? 0) - (ia ?? 0),
    incompleto: aquisicao === null || ia === null,
    aquisicao_cents: aquisicao,
    ia_cents: ia,
  };
}
