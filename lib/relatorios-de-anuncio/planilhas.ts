/**
 * PLANILHAS SIMPLES — cada recorte do relatório como um CSV que o Excel em português abre certo.
 *
 * O formato é o do Excel brasileiro, não o da RFC pura: separador `;` (a vírgula é o decimal aqui),
 * número com vírgula decimal e sem separador de milhar (senão vira texto na célula), e BOM UTF-8 no
 * começo (sem ele o Excel lê os acentos como cp1252). Puro.
 */
import { NOME_DO_RESULTADO } from "./metricas";
import type { Fatia, LinhaComMetricas, Relatorio } from "./montar";

export const TIPOS_DE_PLANILHA = ["campanhas", "conjuntos", "anuncios", "pecas", "dias", "publico", "vendas"] as const;
export type TipoDePlanilha = (typeof TIPOS_DE_PLANILHA)[number];

/** Os recortes que cada planilha precisa ler da plataforma — o resto não é pedido. */
export const LEITURAS_DA_PLANILHA: Record<TipoDePlanilha, readonly ("campanhas" | "conjuntos" | "anuncios" | "dias" | "idadeGenero" | "criativos" | "funil")[]> = {
  campanhas: ["campanhas"],
  conjuntos: ["conjuntos"],
  anuncios: ["anuncios"],
  pecas: ["anuncios", "criativos"],
  dias: ["dias"],
  publico: ["idadeGenero"],
  vendas: ["anuncios", "funil"],
};

type Celula = string | number | null;

function celula(v: Celula): string {
  if (v === null) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(".", ",");
  const seguro = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[;"\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/**
 * Cabeçalho + linhas → CSV com BOM, `;` e CRLF. Texto que começa com `=`/`+`/`-`/`@` ganha `'` na
 * frente: um nome de anúncio escrito como fórmula não executa ao abrir a planilha.
 */
export function paraCsv(cabecalho: readonly string[], linhas: readonly (readonly Celula[])[]): string {
  return "\uFEFF" + [cabecalho, ...linhas].map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
}

const reais = (cents: number | null): number | null => (cents === null ? null : cents / 100);
const casas = (n: number | null, d = 2): number | null => (n === null ? null : Number(n.toFixed(d)));

function colunasDeMetricas(r: Relatorio): string[] {
  const nome = NOME_DO_RESULTADO[r.resultado];
  return [
    `Valor gasto (${r.conta.moeda})`, "Fatia da verba (%)", "Impressões", "Alcance", "Frequência", "Cliques no link", "CTR (%)",
    `CPC (${r.conta.moeda})`, `CPM (${r.conta.moeda})`, "Conversas", "Cadastros", "Compras (Meta)", `Valor das compras (Meta, ${r.conta.moeda})`,
    "Engajamento", "Visualizações de vídeo", "ThruPlays", `${nome.custo[0]!.toUpperCase()}${nome.custo.slice(1)} (${r.conta.moeda})`,
  ];
}

function valoresDeMetricas(l: Pick<LinhaComMetricas, "m" | "d" | "fatiaPct">): Celula[] {
  return [
    reais(l.m.gastoCents), casas(l.fatiaPct), l.m.impressoes, l.m.alcance, casas(l.d.frequencia), l.m.cliquesNoLink, casas(l.d.ctrPct),
    reais(l.d.cpcCents), reais(l.d.cpmCents), l.m.conversas, l.m.cadastros, l.m.compras, reais(l.m.valorDeComprasCents),
    l.m.engajamento, l.m.visualizacoesDeVideo, l.m.thruplays, reais(l.d.custoPorResultadoCents),
  ];
}

function fatiaComoLinha(f: Fatia): Pick<LinhaComMetricas, "m" | "d" | "fatiaPct"> {
  return {
    m: f.m,
    fatiaPct: f.fatiaPct,
    d: {
      ctrPct: f.m.impressoes > 0 ? (f.m.cliquesNoLink / f.m.impressoes) * 100 : null,
      cpcCents: f.m.cliquesNoLink > 0 ? Math.round(f.m.gastoCents / f.m.cliquesNoLink) : null,
      cpmCents: f.m.impressoes > 0 ? Math.round((f.m.gastoCents / f.m.impressoes) * 1000) : null,
      frequencia: f.m.alcance && f.m.alcance > 0 ? f.m.impressoes / f.m.alcance : null,
      custoPorResultadoCents: f.custoPorResultadoCents,
    },
  };
}

export interface Planilha {
  nomeDoArquivo: string;
  conteudo: string;
}

export function montarPlanilha(r: Relatorio, tipo: TipoDePlanilha): Planilha {
  const sufixo = `${r.periodo.de}_a_${r.periodo.ate}`;
  const metricas = colunasDeMetricas(r);
  const arquivo = (nome: string, cabecalho: string[], linhas: Celula[][]): Planilha => ({
    nomeDoArquivo: `${nome}_${sufixo}.csv`,
    conteudo: paraCsv(cabecalho, linhas),
  });

  switch (tipo) {
    case "campanhas":
      return arquivo("campanhas", ["Campanha", "ID", ...metricas], r.campanhas.map((c) => [c.nome, c.id, ...valoresDeMetricas(c)]));
    case "conjuntos":
      return arquivo("conjuntos", ["Conjunto", "Campanha", "ID", ...metricas], r.conjuntos.map((c) => [c.nome, c.campanha ?? "", c.id, ...valoresDeMetricas(c)]));
    case "anuncios":
      return arquivo(
        "anuncios",
        ["Anúncio", "Conjunto", "Campanha", "ID", ...metricas],
        r.anuncios.map((a) => [a.nome, a.conjunto ?? "", a.campanha ?? "", a.id, ...valoresDeMetricas(a)]),
      );
    case "pecas":
      return arquivo(
        "pecas",
        ["Peça", "Anúncios com esta peça", "Título", "Texto", "Link da publicação", ...metricas],
        r.pecas.map((p) => [p.nome, p.anuncios, p.titulo, p.texto, p.permalink, ...valoresDeMetricas(p)]),
      );
    case "dias":
      return arquivo("dia_a_dia", ["Data", ...metricas], r.porDia.map((f) => [f.chave, ...valoresDeMetricas(fatiaComoLinha(f))]));
    case "publico":
      return arquivo("publico_idade_genero", ["Idade e gênero", ...metricas], r.porIdadeGenero.map((f) => [f.chave, ...valoresDeMetricas(fatiaComoLinha(f))]));
    case "vendas":
      return arquivo(
        "vendas_por_anuncio",
        ["Anúncio", "ID", "Contatos no atendimento", "Compradores", `Vendas registradas (${r.conta.moeda})`, `Valor gasto (${r.conta.moeda})`, "Retorno (vendas ÷ gasto)"],
        (r.vendas?.linhas ?? []).map((v) => [v.nome, v.anuncio, v.leads, v.compradores, reais(v.receitaCents), reais(v.gastoCents), casas(v.retorno)]),
      );
  }
}
