/**
 * O TESTE NO HISTÓRICO — a regra do piloto rodada sobre os últimos 60 dias da conta, uma vez por
 * semana de história: "se eu estivesse no comando naquele dia, o que teria feito, e deu certo?".
 * Responde se o piloto ganha da operação manual ANTES de ele mexer em dinheiro (docs §8).
 *
 * Limites conhecidos (ditos na tela, não escondidos):
 *  - a veiculação e o orçamento de cada dia passado não são lidos: toda campanha com gasto conta como
 *    ligada, e a decisão de orçamento sem gasto depois fica sem veredito;
 *  - a receita é a da coorte (quem entrou pelo anúncio na janela), e a venda dessa coorte pode ter
 *    caído depois da janela — o mesmo critério da tela de comparação.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { compararAnuncios } from "@/lib/anuncio/comparacao-por-anuncio";
import type { FunilDoAnuncio } from "@/lib/anuncio/resultado-por-anuncio";
import { lerAnunciosComCompras, type AnuncioComCompras } from "@/lib/plataformas-de-anuncio/meta/insights";

import { avaliar, impactoEstimadoCents, DIAS_DE_AVALIACAO, type ResultadoDepois } from "./avaliacao";
import { decidir, type CampanhaDoPiloto, type DecisaoDoPiloto } from "./decisoes";

const DIA_MS = 86_400_000;
export const DIAS_DO_TESTE = 60;
const PASSO_DIAS = 7;
/** Orçamento nominal: o do passado não é lido; só a direção (subir/baixar) importa no teste. */
const ORCAMENTO_NOMINAL_CENTS = 10_000;

export interface PorAcao {
  decisoes: number;
  avaliadas: number;
  acertos: number;
  impactoCents: number;
}

export interface TesteHistorico {
  de: string;
  ate: string;
  pontos: number;
  decisoes: number;
  avaliadas: number;
  acertos: number;
  impactoCents: number;
  porAcao: Record<string, PorAcao>;
  rodadoEm: string;
}

const dia = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const somaDias = (d: string, n: number) => dia(new Date(`${d}T00:00:00Z`).getTime() + n * DIA_MS);

/** Os dias de decisão: um por semana, cada um com os 7 dias seguintes já fechados. */
export function pontosDoTeste(ontem: string): string[] {
  const pontos: string[] = [];
  for (let d = somaDias(ontem, -DIAS_DO_TESTE); somaDias(d, DIAS_DE_AVALIACAO - 1) <= ontem; d = somaDias(d, PASSO_DIAS)) pontos.push(d);
  return pontos;
}

/** O resultado dos 7 dias depois, por decisão: do anúncio, ou a soma dos anúncios da campanha. */
export function resultadoDepois(
  x: Pick<DecisaoDoPiloto, "objetoTipo" | "objetoId">,
  depois: readonly AnuncioComCompras[],
  funil: ReadonlyMap<string, FunilDoAnuncio>,
): ResultadoDepois | null {
  const alvo = depois.filter((a) => (x.objetoTipo === "anuncio" ? a.adId === x.objetoId : a.campanhaId === x.objetoId));
  if (alvo.length === 0) return null;
  return {
    gastoCents: alvo.reduce((s, a) => s + a.gastoCents, 0),
    receitaCents: alvo.reduce((s, a) => s + (funil.get(a.adId)?.receita_cents ?? 0), 0),
  };
}

export function somarTeste(itens: readonly { acao: string; veredito: boolean | null; impactoCents: number }[]): Pick<TesteHistorico, "decisoes" | "avaliadas" | "acertos" | "impactoCents" | "porAcao"> {
  const porAcao: Record<string, PorAcao> = {};
  for (const i of itens) {
    const p = (porAcao[i.acao] ??= { decisoes: 0, avaliadas: 0, acertos: 0, impactoCents: 0 });
    p.decisoes += 1;
    if (i.veredito !== null) {
      p.avaliadas += 1;
      if (i.veredito) p.acertos += 1;
    }
    p.impactoCents += i.impactoCents;
  }
  const v = Object.values(porAcao);
  return {
    decisoes: itens.length,
    avaliadas: v.reduce((s, p) => s + p.avaliadas, 0),
    acertos: v.reduce((s, p) => s + p.acertos, 0),
    impactoCents: v.reduce((s, p) => s + p.impactoCents, 0),
    porAcao,
  };
}

export async function funilDe(admin: SupabaseClient, org: string, de: string, ateExclusivo: string): Promise<Map<string, FunilDoAnuncio> | null> {
  const { data, error } = await admin.rpc("fn_resultado_por_anuncio", {
    p_org: org,
    p_de: `${de}T00:00:00Z`,
    p_ate: `${ateExclusivo}T00:00:00Z`,
  });
  if (error) return null;
  return new Map(((data ?? []) as unknown as FunilDoAnuncio[]).filter((f) => f.anuncio).map((f) => [f.anuncio as string, f]));
}

/** Um dia de decisão: o que o piloto teria feito e como cada decisão se saiu. `null` = leitura falhou. */
async function rodarPonto(admin: SupabaseClient, e: { org: string; token: string; contaId: string }, d: string) {
  const deRecente = somaDias(d, -14);
  const ontemDoPonto = somaDias(d, -1);
  const [recente, fRecente, fTotal] = await Promise.all([
    lerAnunciosComCompras(e.token, e.contaId, { de: deRecente, ate: ontemDoPonto }),
    funilDe(admin, e.org, deRecente, d),
    funilDe(admin, e.org, "2000-01-01", d),
  ]);
  if (!recente.ok || !fRecente || !fTotal) return null;
  const rodaram = recente.dados.filter((a) => a.gastoCents > 0).map((a) => a.adId);
  if (rodaram.length === 0) return [];
  const fimDepois = somaDias(d, DIAS_DE_AVALIACAO - 1);
  const [total, depois, fDepois] = await Promise.all([
    lerAnunciosComCompras(e.token, e.contaId, { de: somaDias(d, -365), ate: ontemDoPonto }, rodaram),
    lerAnunciosComCompras(e.token, e.contaId, { de: d, ate: fimDepois }, rodaram),
    funilDe(admin, e.org, d, somaDias(fimDepois, 1)),
  ]);
  if (!total.ok || !depois.ok || !fDepois) return null;

  const anuncios = compararAnuncios({
    total: total.dados, recente: recente.dados, funilTotal: [...fTotal.values()], funilRecente: [...fRecente.values()], veiculacao: new Map(),
  });
  const campanhas: CampanhaDoPiloto[] = [...new Map(anuncios.filter((a) => a.campanhaId).map((a) => [a.campanhaId as string, a.campanha])).entries()].map(
    ([id, nome]) => ({ id, nome: nome ?? id, ativa: true, orcamentoDiarioCents: ORCAMENTO_NOMINAL_CENTS, pausadaDesde: null }),
  );
  return decidir({ anuncios, campanhas, agora: new Date(`${d}T12:00:00Z`) }).map((x) => {
    const r = resultadoDepois(x, depois.dados, fDepois);
    return { acao: x.acao, veredito: avaliar(x.acao, r), impactoCents: impactoEstimadoCents(x.acao, r) };
  });
}

export async function rodarTesteHistorico(
  admin: SupabaseClient,
  e: { org: string; token: string; contaId: string; ontem: string },
): Promise<TesteHistorico | null> {
  const pontos = pontosDoTeste(e.ontem);
  const itens: { acao: string; veredito: boolean | null; impactoCents: number }[] = [];
  // De dois em dois: a Graph limita leituras simultâneas de insights por conta.
  for (let i = 0; i < pontos.length; i += 2) {
    const lote = await Promise.all(pontos.slice(i, i + 2).map((d) => rodarPonto(admin, e, d)));
    if (lote.some((l) => l === null)) return null;
    for (const l of lote) itens.push(...(l ?? []));
  }
  return {
    de: pontos[0] ?? e.ontem,
    ate: e.ontem,
    pontos: pontos.length,
    ...somarTeste(itens),
    rodadoEm: new Date().toISOString(),
  };
}

const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function fraseDoTeste(t: TesteHistorico): string {
  const pct = t.avaliadas > 0 ? ` — ${t.acertos} de ${t.avaliadas} se confirmaram (${Math.round((100 * t.acertos) / t.avaliadas)}%)` : "";
  const sinal = t.impactoCents >= 0 ? "a mais" : "a menos";
  return `Teste nos últimos ${DIAS_DO_TESTE} dias: ${t.decisoes} decisões${pct}; saldo estimado ${reais(Math.abs(t.impactoCents))} ${sinal} que a operação real.`;
}
