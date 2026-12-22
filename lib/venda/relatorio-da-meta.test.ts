import { describe, expect, it } from "vitest";

import { diasEntre, planoDaMeta } from "./meta-de-receita";
import type { PainelDeEscala } from "./painel-de-escala";
import { compradorasNovasDoRelatorio, linhasPorProduto, textoDoRelatorioDoDia } from "./relatorio-da-meta";

const reais = (c: number) => `R$ ${(c / 100).toFixed(0)}`;
const UNIFORME = [1, 1, 1, 1, 1, 1, 1];

function painel(comMeta: boolean): PainelDeEscala {
  const receita = new Map(diasEntre("2026-11-01", "2026-11-26").map((d) => [d, 42_200]));
  const metas = comMeta ? { receita_mensal_cents: 10_000_000 } : null;
  return {
    hoje: "2026-11-27",
    fuso: "America/Sao_Paulo",
    diasCorridos: 27,
    diasDoMes: 30,
    metas,
    plano: metas ? planoDaMeta({ metas, hoje: "2026-11-27", fracaoDoDia: 0.3, receitaPorDia: receita, pesos: UNIFORME }) : null,
    pesos: UNIFORME,
    funil: { mes: { contatos: 2099, compradoras: 140, receita: 1_139_200 }, mesPassado: { contatos: 0, compradoras: 0, receita: 0 } },
    faixas: [],
    recompra: { compradoras: 0, recompraram: 0, maiorGasto: 0 },
    numeros: [],
    anuncios: { estado: "ok", gastoDoMes: 0 },
    assinaturasAtivas: 0,
    alavanca: comMeta ? "receita" : null,
    ofertas: null,
    porDia: [...receita].map(([dia, r]) => ({ dia, receita: r, meta: null, novas: dia >= "2026-11-20" ? 3 : 7 })),
  };
}

describe("relatório do dia da meta", () => {
  it("sem meta não há relatório", () => {
    expect(textoDoRelatorioDoDia(painel(false), reais)).toBeNull();
  });

  it("diz ontem contra a meta, o ritmo e o que falta por dia", () => {
    const r = textoDoRelatorioDoDia(painel(true), reais)!;
    expect(r.titulo).toBe("Meta do dia — 27/11");
    expect(r.severidade).toBe("warn");
    expect(r.corpo).toContain("Ontem: R$ 422 de R$ 3333 (13%).");
    expect(r.corpo).toContain("atrasada");
    expect(r.corpo).toContain("nos 4 dias que faltam");
    expect(r.corpo).toContain("140 compradoras (6.7%)");
    expect(r.corpo).toContain("recebe primeiro a que mais rende");
  });

  it("quebra a meta de cada produto em ontem, semana, mês e trimestre", () => {
    const p = painel(true);
    const vendas = [
      { produto: "Sinastria Amorosa", dia: "2026-11-26", n: 1 },
      { produto: "Sinastria Amorosa", dia: "2026-11-03", n: 2 },
      { produto: "2× Pergunta nova", dia: "2026-11-26", n: 3 },
      { produto: "Pergunta nova", dia: "2026-10-15", n: 4 },
      { produto: "Sinastria Amorosa", dia: "2026-11-27", n: 9 }, // hoje: fora
    ];
    const linhas = linhasPorProduto(p, { "Sinastria Amorosa": 30, "Pergunta nova": 60 }, vendas);
    expect(linhas[0]).toBe("• Pergunta nova: hoje 2 · ontem 3 de 2 · semana 3 de 14 · mês 3 de 60 · trimestre 7 de 180");
    expect(linhas[1]).toBe("• Sinastria Amorosa: hoje 1 · ontem 1 de 1 · semana 1 de 7 · mês 3 de 30 · trimestre 3 de 90");
    const r = textoDoRelatorioDoDia(p, reais, linhas)!;
    expect(r.corpo).toContain("Por produto (vendas até ontem):\n• Pergunta nova");
    expect(r.corpo.trimEnd().endsWith("O painel completo está em Escalar.")).toBe(true);
  });
});

describe("compradoras novas no relatório do dia", () => {
  it("ontem e as médias de 7 e 28 dias até ontem, sem contar hoje", () => {
    const p = painel(true);
    // 20–26/11 têm 3 por dia; 01–19/11 têm 7. Os 28 dias até ontem são 30/10–26/11: só 26 deles existem.
    expect(compradorasNovasDoRelatorio(p)).toEqual({ ontem: 3, media7: 3, media28: Math.round(((19 * 7 + 7 * 3) / 28) * 10) / 10 });
    const r = textoDoRelatorioDoDia(p, reais)!;
    expect(r.corpo).toContain("Compradoras novas (primeira compra): ontem 3 · média de 3 por dia nos últimos 7 dias");
  });
});
