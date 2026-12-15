import { describe, expect, it } from "vitest";

import { janelaDaEntrada, lucroDaCliente } from "./custo-e-lucro";

describe("janela da entrada", () => {
  it("os 7 dias que terminam no dia em que ela entrou, no fuso da organização", () => {
    // 15/12 01:00 UTC ainda é 14/12 no Brasil.
    expect(janelaDaEntrada("2026-12-15T01:00:00Z", "America/Sao_Paulo")).toEqual({ de: "2026-12-08", ate: "2026-12-14" });
  });
});

describe("lucro da cliente", () => {
  const base = { faturamentoCents: 52_700, veioDeAnuncio: true, cotacao: 5.5 };

  it("faturamento − custo por lead − IA convertida pela cotação", () => {
    expect(lucroDaCliente({ ...base, aquisicao: { cents: 1_240, moeda: "BRL" }, iaUsdCents: 40 })).toEqual({
      lucro_cents: 52_700 - 1_240 - 220,
      incompleto: false,
      aquisicao_cents: 1_240,
      ia_cents: 220,
    });
  });

  it("anúncio sem gasto lido NÃO vira zero: lucro incompleto", () => {
    const l = lucroDaCliente({ ...base, aquisicao: null, iaUsdCents: 0 });
    expect(l).toMatchObject({ aquisicao_cents: null, incompleto: true, lucro_cents: 52_700 });
  });

  it("sem anúncio, aquisição zero é zero de verdade", () => {
    expect(lucroDaCliente({ ...base, veioDeAnuncio: false, aquisicao: null, iaUsdCents: 0 })).toMatchObject({ aquisicao_cents: 0, incompleto: false });
  });

  it("gasto em outra moeda não é convertido; IA sem cotação também não", () => {
    expect(lucroDaCliente({ ...base, aquisicao: { cents: 500, moeda: "USD" }, iaUsdCents: 40, cotacao: null })).toMatchObject({
      aquisicao_cents: null,
      ia_cents: null,
      incompleto: true,
    });
  });
});
