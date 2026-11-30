import { describe, expect, it } from "vitest";

import { NIVEIS, trilhaDeConquistas } from "./niveis";

describe("trilhaDeConquistas", () => {
  it("sem venda, nada conquistado e a próxima é a primeira", () => {
    const t = trilhaDeConquistas([]);
    expect(t.totalCentavos).toBe(0);
    expect(t.degraus.every((d) => d.conquistadoEm === null)).toBe(true);
    expect(t.proxima).toBe("primeira-palavra");
    expect(t.posicao).toBe(0);
  });

  it("a data de cada placa é a da venda que cruzou o marco, em ordem de pagamento, mesmo vindo fora de ordem", () => {
    const t = trilhaDeConquistas([
      { total_cents: 6_000_00, created_at: "2026-11-07T15:00:00Z" },
      { total_cents: 130_00, created_at: "2026-10-06T12:00:00Z" },
      { total_cents: 5_000_00, created_at: "2026-10-20T12:00:00Z" },
    ]);
    const em = Object.fromEntries(t.degraus.map((d) => [d.chave, d.conquistadoEm]));
    expect(em["primeira-palavra"]).toBe("2026-10-06T12:00:00Z");
    expect(em.eco).toBe("2026-11-07T15:00:00Z");
    expect(em.coro).toBeNull();
    expect(t.totalCentavos).toBe(11_130_00);
    expect(t.proxima).toBe("coro");
  });

  it("uma venda grande cruza vários degraus de uma vez, todos com a mesma data", () => {
    const t = trilhaDeConquistas([{ total_cents: 120_000_00, created_at: "2026-11-01T00:00:00Z" }]);
    expect(t.degraus.filter((d) => d.conquistadoEm === "2026-11-01T00:00:00Z").map((d) => d.chave)).toEqual([
      "primeira-palavra",
      "eco",
      "coro",
      "ressonancia",
    ]);
    expect(t.proxima).toBe("palco");
  });

  it("a posição fica entre os degraus, proporcional ao valor (R$ 30 mil: metade do caminho de Eco a Coro)", () => {
    const t = trilhaDeConquistas([{ total_cents: 30_000_00, created_at: "2026-11-01T00:00:00Z" }]);
    expect(t.posicao).toBeCloseTo((1 + 0.5) / (NIVEIS.length - 1));
  });

  it("trilha inteira: sem próxima e posição 1", () => {
    const t = trilhaDeConquistas([{ total_cents: 10_000_000_00, created_at: "2026-11-01T00:00:00Z" }]);
    expect(t.proxima).toBeNull();
    expect(t.posicao).toBe(1);
  });

  it("os marcos sobem estritamente", () => {
    const marcos = NIVEIS.map((n) => n.centavos);
    expect(marcos).toEqual([...marcos].sort((a, b) => a - b));
    expect(new Set(marcos).size).toBe(marcos.length);
  });
});
