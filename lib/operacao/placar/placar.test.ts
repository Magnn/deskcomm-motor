import { describe, expect, it } from "vitest";

import { textoDoPlacar, type SemanaDoPlacar } from "./placar";

// Números reais da ARCANUM, lidos em 19/12/2026 (k = 0 é a semana de 07/12).
const semana = (k: number, inicio: string, s: Partial<SemanaDoPlacar>): SemanaDoPlacar => ({
  k,
  inicio,
  receitaCents: 0,
  vendas: 0,
  receitaRecompraCents: 0,
  leads: 0,
  coorte: 0,
  ouviramPreco: 0,
  pagaram72h: 0,
  receita72hCents: 0,
  horasDePane: 0,
  ...s,
});

const REAIS: SemanaDoPlacar[] = [
  semana(0, "2026-12-07", { receitaCents: 447200, vendas: 64, receitaRecompraCents: 103800, leads: 718, coorte: 718, ouviramPreco: 479, pagaram72h: 31, receita72hCents: 300000, horasDePane: 13.5 }),
  semana(1, "2026-11-30", { receitaCents: 643338, vendas: 76, receitaRecompraCents: 102400, leads: 783, coorte: 783, ouviramPreco: 518, pagaram72h: 44, receita72hCents: 456338 }),
  semana(2, "2026-11-23", { receitaCents: 442636, vendas: 64, receitaRecompraCents: 37700, leads: 703, coorte: 703, ouviramPreco: 423, pagaram72h: 40, receita72hCents: 372600 }),
  semana(3, "2026-11-16", { receitaCents: 184600, vendas: 43, receitaRecompraCents: 58400, leads: 374, coorte: 374, ouviramPreco: 288, pagaram72h: 22, receita72hCents: 148500 }),
  semana(4, "2026-11-09", { receitaCents: 316500, vendas: 61, receitaRecompraCents: 93000, leads: 512, coorte: 512, ouviramPreco: 400, pagaram72h: 25, receita72hCents: 185200 }),
];

describe("textoDoPlacar", () => {
  it("monta a semana contra a média das 4 anteriores", () => {
    const t = textoDoPlacar(REAIS)!;
    expect(t.titulo).toBe("Placar da semana — 07/12 a 13/12");
    const linhas = t.corpo.split("\n");
    expect(linhas[0]).toMatch(/^Receita: R\$\s4\.472 \(média das 4 anteriores: R\$\s3\.968, \+13%\)$/);
    expect(linhas[1]).toMatch(/^Vendas: 64 · tíquete R\$\s70/);
    expect(linhas[4]).toBe("Pagaram em 72 h: 4,3% (média 5,5%, −22%)");
    expect(linhas[7]).toBe("Horas de pane: 13,5 h");
    expect(t.corpo).not.toContain("já tiveram 72 h"); // semana inteira madura: sem a ressalva
  });

  it("avisa quando as taxas de 72 h ainda não contam a semana inteira", () => {
    const parcial = REAIS.map((s) => (s.k === 0 ? { ...s, coorte: 500 } : s));
    expect(textoDoPlacar(parcial)!.corpo).toContain("contam as 500 leads que já tiveram 72 h");
  });

  it("semana sem venda nem lead não manda placar", () => {
    expect(textoDoPlacar([semana(0, "2026-12-14", {}), ...REAIS.slice(1)])).toBeNull();
  });

  it("sem histórico, não divide por zero", () => {
    const t = textoDoPlacar([REAIS[0]!])!;
    expect(t.corpo).toContain("Receita: R$");
    expect(t.corpo).not.toContain("NaN");
  });
});
