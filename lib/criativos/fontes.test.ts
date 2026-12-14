import { describe, expect, it } from "vitest";

import { limparFala, rankearAnuncios } from "./fontes";

describe("limparFala", () => {
  it("tira link e documento, descarta fala curta", () => {
    expect(limparFala("oi")).toBeNull();
    expect(limparFala("ok obrigada")).toBeNull();
    expect(limparFala("Quero saber se ele vai voltar https://x.com/a 123.456.789-00")).toBe("Quero saber se ele vai voltar");
  });
});

describe("rankearAnuncios — vencedor é quem trouxe receita, com a copy que estava no ar", () => {
  const c = (id: string, ad: string, titulo?: string) => ({ id, source_metadata: { ad_id: ad, ad_title: titulo, ad_body: titulo ? `texto ${titulo}` : undefined } });
  it("ordena pela receita e ignora anúncio sem venda ou sem texto", () => {
    const r = rankearAnuncios(
      [c("1", "A", "Mesa aberta"), c("2", "A"), c("3", "B", "Sumiu"), c("4", "C", "Sem venda"), c("5", "D")],
      new Map([["1", 5000], ["2", 13000], ["3", 2700], ["5", 9000]]),
    );
    expect(r.map((v) => v.anuncio)).toEqual(["A", "B"]);
    expect(r[0]).toMatchObject({ contatos: 2, compradores: 2, receitaCents: 18000, titulo: "Mesa aberta" });
  });
});
