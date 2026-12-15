import { describe, expect, it } from "vitest";

import type { PricingConfig } from "@/lib/preco/tipos";

import { acharOferta, diretivaDaOferta, ofertasDaTabela } from "./ofertas-do-painel";

const pricing = {
  enabled: true,
  list_price_cents: 13_000,
  steps: [],
  list_product_links: [
    { name: "Abertura do Coração", url: "https://pay.exemplo/a" },
    { name: "abertura do coracao", url: "https://pay.exemplo/b" },
  ],
  extras: [
    { name: "Pergunta nova", price_cents: 2_700, when: "Quando ela quer saber de outra pessoa ou outro assunto." },
    { name: "Sinastria", price_cents: 9_700, when: "Quando ela tem a data de nascimento dos dois." },
  ],
} as unknown as PricingConfig;

describe("ofertas do painel", () => {
  it("produto principal ao valor de venda, mais as cobranças avulsas, sem repetir nome", () => {
    expect(ofertasDaTabela(pricing)).toEqual([
      { nome: "Abertura do Coração", preco_cents: 13_000, quando: null, tipo: "produto" },
      { nome: "Pergunta nova", preco_cents: 2_700, quando: "Quando ela quer saber de outra pessoa ou outro assunto.", tipo: "extra" },
      { nome: "Sinastria", preco_cents: 9_700, quando: "Quando ela tem a data de nascimento dos dois.", tipo: "extra" },
    ]);
  });

  it("tabela desligada ou ausente: nenhum botão", () => {
    expect(ofertasDaTabela({ ...pricing, enabled: false })).toEqual([]);
    expect(ofertasDaTabela(null)).toEqual([]);
  });

  it("acha pelo nome sem acento e sem caixa; nome fora da tabela não vira oferta", () => {
    expect(acharOferta(pricing, "SINASTRIA")?.preco_cents).toBe(9_700);
    expect(acharOferta(pricing, "Sinastria grátis")).toBeNull();
  });

  it("a diretiva leva o valor da TABELA e proíbe chave e link nesta mensagem", () => {
    const d = diretivaDaOferta(acharOferta(pricing, "Sinastria")!);
    expect(d).toMatch(/Sinastria, por R\$ 97,00/);
    expect(d).toMatch(/data de nascimento dos dois/);
    expect(d).toMatch(/Não mande chave Pix nem link/);
  });
});
