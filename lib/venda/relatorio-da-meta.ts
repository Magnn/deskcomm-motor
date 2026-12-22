/**
 * O RELATÓRIO DO DIA da meta de receita: o texto do aviso que abre na Central toda manhã
 * (`app/api/v1/cron/relatorio-da-meta`). Ontem contra a meta de ontem, o ritmo do mês, da semana e
 * do trimestre, o que falta por dia e o funil do mês. Puro.
 */
import type { PainelDeEscala } from "./painel-de-escala";
import { conversaoDe, porCompradoraDe, metaDoDia, somarDias, diasEntre, type Ritmo } from "./meta-de-receita";
import { chaveDoProduto } from "./meta-do-mes";

export const TITULO_DO_RELATORIO = "Meta do dia";

const NOME_DO_RITMO: Record<Ritmo, string> = { adiantada: "adiantada", no_ritmo: "no ritmo", atrasada: "atrasada" };
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

/** Vendas de um produto num dia local (do livro de receita, sem estornadas). */
export interface VendasDoProdutoNoDia {
  produto: string;
  dia: string;
  n: number;
}

const qtd = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));

/**
 * A meta de cada produto (`pricing.metas_por_produto`, vendas no mês) quebrada como a de receita: ontem, semana,
 * mês e trimestre, com os mesmos pesos por dia da semana. O trimestre é 3× a meta do mês. Só os produtos com meta
 * própria: a meta geral é piso, e listar o catálogo inteiro afogaria o aviso. Pura.
 */
export function linhasPorProduto(
  painel: PainelDeEscala,
  metasPorProduto: Readonly<Record<string, number>>,
  vendas: readonly VendasDoProdutoNoDia[],
): string[] {
  const { plano, pesos } = painel;
  if (!plano) return [];
  const ontem = somarDias(painel.hoje, -1);
  const conta = (k: string, de: string, ate: string) =>
    vendas.reduce((s, v) => (v.dia >= de && v.dia <= ate && chaveDoProduto(v.produto) === k ? s + v.n : s), 0);
  return Object.entries(metasPorProduto)
    .sort((a, b) => b[1] - a[1])
    .map(([produto, meta]) => {
      const k = chaveDoProduto(produto);
      const metaOntem = Math.round(metaDoDia(ontem, meta, pesos) * 10) / 10;
      const dias = diasEntre(plano.semana.inicio, plano.semana.fim);
      const metaSemana = Math.round(dias.reduce((s, d) => s + metaDoDia(d, meta, pesos), 0));
      const metaHoje = Math.round(metaDoDia(painel.hoje, meta, pesos) * 10) / 10;
      return `• ${produto}: hoje ${qtd(metaHoje)} · ontem ${conta(k, ontem, ontem)} de ${qtd(metaOntem)} · semana ${conta(k, plano.semana.inicio, ontem)} de ${metaSemana} · mês ${conta(k, plano.mes.inicio, ontem)} de ${meta} · trimestre ${conta(k, plano.trimestre.inicio, ontem)} de ${meta * 3}`;
    });
}

/**
 * Compradoras novas de ontem e a média por dia dos 7 e dos 28 dias até ontem. A taxa por contato cai sempre que o
 * volume de anúncio sobe; quantas pessoas compram pela primeira vez por dia é o que diz se a venda caiu. Pura.
 */
export function compradorasNovasDoRelatorio(painel: Pick<PainelDeEscala, "hoje" | "porDia">): { ontem: number; media7: number; media28: number } {
  const ontem = somarDias(painel.hoje, -1);
  const soma = (dias: number) => {
    const de = somarDias(painel.hoje, -dias);
    return painel.porDia.reduce((s, d) => (d.dia >= de && d.dia <= ontem ? s + d.novas : s), 0);
  };
  const media = (dias: number) => Math.round((soma(dias) / dias) * 10) / 10;
  return { ontem: painel.porDia.find((d) => d.dia === ontem)?.novas ?? 0, media7: media(7), media28: media(28) };
}

export function textoDoRelatorioDoDia(
  painel: PainelDeEscala,
  reais: (centavos: number) => string,
  porProduto: readonly string[] = [],
): { titulo: string; corpo: string; severidade: "info" | "warn" } | null {
  const { plano, metas } = painel;
  if (!plano || !metas) return null;
  const ontem = somarDias(painel.hoje, -1);
  const feitoOntem = painel.porDia.find((d) => d.dia === ontem)?.receita ?? 0;
  const metaOntem = Math.round(metaDoDia(ontem, metas.receita_mensal_cents, painel.pesos));
  const f = painel.funil.mes;
  const novas = compradorasNovasDoRelatorio(painel);
  const linhas = [
    `Ontem: ${reais(feitoOntem)} de ${reais(metaOntem)} (${pct(feitoOntem, metaOntem)}).`,
    `Mês: ${reais(plano.mes.feito)} de ${reais(plano.mes.meta)} — ${NOME_DO_RITMO[plano.mes.ritmo]} (${pct(plano.mes.feito, plano.mes.previsto)} do previsto até agora). Se continuar assim, fecha em ${reais(plano.mes.projecao)}.`,
    `Para fechar o mês: ${reais(plano.faltaPorDia)} por dia nos ${plano.diasQueFaltam} dias que faltam.`,
    `Semana: ${reais(plano.semana.feito)} de ${reais(plano.semana.meta)} — ${NOME_DO_RITMO[plano.semana.ritmo]}.`,
    `Trimestre: ${reais(plano.trimestre.feito)} de ${reais(plano.trimestre.meta)} — ${NOME_DO_RITMO[plano.trimestre.ritmo]}.`,
    `Compradoras novas (primeira compra): ontem ${novas.ontem} · média de ${qtd(novas.media7)} por dia nos últimos 7 dias · ${qtd(novas.media28)} por dia nos últimos 28.`,
    `Funil do mês: ${f.contatos} contatos novos, ${f.compradoras} compradoras (${(conversaoDe(f) * 100).toFixed(1)}%), ${reais(Math.round(porCompradoraDe(f)))} por compradora.`,
    painel.alavanca === "receita"
      ? "Ofertas automáticas: com o mês atrasado, quem ainda não ouviu uma oferta recebe primeiro a que mais rende por envio. O cuidado com cada pessoa e o espaço entre ofertas não mudam."
      : "Ofertas automáticas: no ritmo, as ofertas se espalham pelo catálogo para cada produto chegar à sua meta.",
    ...(porProduto.length > 0 ? ["Por produto (vendas até ontem):", ...porProduto] : []),
    "O painel completo está em Escalar.",
  ];
  const [d, m] = [painel.hoje.slice(8, 10), painel.hoje.slice(5, 7)];
  return { titulo: `${TITULO_DO_RELATORIO} — ${d}/${m}`, corpo: linhas.join("\n"), severidade: plano.mes.ritmo === "atrasada" ? "warn" : "info" };
}
