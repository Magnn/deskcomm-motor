import { describe, expect, it } from "vitest";

import { compararAnuncios, sugestao, type Janela } from "./comparacao-por-anuncio";

const j = (gastoCents: number, retorno: number | null, compradores = 3): Janela => ({
  gastoCents, leads: 100, compradores, receitaCents: retorno === null ? 0 : Math.round(gastoCents * retorno),
  retorno, retornoNaPlataforma: null, comprasNaPlataforma: 0,
});

describe("sugestao — retornos medidos em 14/12/2026 (total × 14 dias)", () => {
  it.each([
    ["A1 do 5416, bom nas duas", 3.73, 3.38, "manter"],
    ["A6 do 5416, fraco nas duas", 1.13, 1.32, "pausar"],
    ["A4 do 5416, era bom e cansou", 2.61, 1.43, "caindo"],
    ["A6 do 5617, médio no total e fraco agora", 1.84, 1.36, "caindo"],
    ["A4 do 5617, fraco nas duas", 1.36, 0.86, "pausar"],
    ["meio-termo recente", 2.4, 1.8, "observar"],
  ] as const)("%s → %s", (_, total, recente, esperado) => {
    expect(sugestao(j(100_000, total), j(30_000, recente))).toBe(esperado);
  });

  it("pouco gasto e nenhuma compradora nos 14 dias = pouco dado, mesmo com retorno zero", () => {
    expect(sugestao(j(100_000, 3), j(4_000, 0, 0))).toBe("pouco_dado");
  });

  it("pouco gasto mas já vendeu: julga", () => {
    expect(sugestao(j(100_000, 3), j(4_000, 5, 1))).toBe("manter");
  });
});

describe("compararAnuncios", () => {
  const meta = (adId: string, gasto: number, receitaMeta = 0) => ({
    adId, nome: `Anúncio ${adId}`, campanhaId: "c", campanha: "Campanha", gastoCents: gasto, comprasNaPlataforma: 2, receitaNaPlataformaCents: receitaMeta,
  });
  const funil = (anuncio: string, receita: number, compradores = 2) => ({
    anuncio, titulo: null, leads: 50, engajaram: 30, ouviram_preco: 20, receberam_link: 10, compradores, compras: compradores, receita_cents: receita,
  });

  const r = compararAnuncios({
    total: [meta("a", 100_000, 260_000), meta("b", 100_000), meta("parado", 50_000)],
    recente: [meta("a", 30_000, 60_000), meta("b", 30_000)],
    funilTotal: [funil("a", 300_000), funil("b", 110_000)],
    funilRecente: [funil("a", 90_000), funil("b", 30_000)],
    veiculacao: new Map([["b", "PAUSED"]]),
  });

  it("só entra quem gastou nos 14 dias, e o que pede ação vem primeiro", () => {
    expect(r.map((x) => [x.adId, x.sugestao])).toEqual([["b", "pausar"], ["a", "manter"]]);
  });

  it("põe o retorno da plataforma ao lado do real", () => {
    const a = r.find((x) => x.adId === "a")!;
    expect(a.total.retorno).toBe(3);
    expect(a.total.retornoNaPlataforma).toBe(2.6);
    expect(a.recente.retornoNaPlataforma).toBe(2);
    expect(r.find((x) => x.adId === "b")!.veiculacao).toBe("PAUSED");
  });
});
