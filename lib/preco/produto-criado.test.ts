import { describe, expect, it } from "vitest";

import { MAX_PRODUTOS_CRIADOS, precosDaTabela, produtoCriado } from "./produto-criado";
import type { Extra } from "./tipos";

const extra = (name: string, price_cents: number, over: Partial<Extra> = {}): Extra => ({ name, price_cents, when: "quando ela pedir", ...over });
const pricing = { list_price_cents: 13000, extras: [extra("Pergunta nova", 2700), extra("Sinastria Amorosa", 3700), extra("Refazer o trabalho", 28000)] };
const catalogo = { enabled: true, produtos: [{ nome: "Oração dos Sonhos", preco_cents: 3500, link: "https://x/o", ativo: true, entrega: "conversa", pede: [], espera_horas: 0 }] } as never;

const pedido = {
  nome: "Banho de Mel do Reencontro",
  o_que_e: "Um banho de mel ensinado passo a passo para o reencontro.",
  quando_oferecer: "Ela quer reaproximar e pergunta o que pode fazer em casa.",
  como_entregar: "Depois de pago, peça o nome dele e ensine o banho em 3 balões, com o que usar e a reza curta.",
  preco_cents: 3700,
};

describe("produto criado pela agente", () => {
  it("a tabela é o que a casa já pratica, até o valor do trabalho", () => {
    expect(precosDaTabela(pricing, catalogo)).toEqual([2700, 3500, 3700, 13000]);
  });

  it("cria com preço da tabela, entrega na conversa e a marca de criado pela agente", () => {
    const r = produtoCriado({ ...pedido, palavras_dela: ["banho", "reencontro"] }, pricing, catalogo);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.extra).toMatchObject({ name: pedido.nome, price_cents: 3700, created_by_agent: true, themes: ["banho", "reencontro"] });
    expect(r.extra.delivery).toContain("Como entregar: Depois de pago");
  });

  it("recusa preço fora da tabela e ensina os valores", () => {
    const r = produtoCriado({ ...pedido, preco_cents: 4900 }, pricing, catalogo);
    expect(r).toEqual({ ok: false, ensino: expect.stringContaining("R$ 27, R$ 35, R$ 37, R$ 130") });
  });

  it("recusa o que já existe, nas cobranças ou no catálogo, escrito de outro jeito", () => {
    expect(produtoCriado({ ...pedido, nome: "pergunta_nova" }, pricing, catalogo)).toMatchObject({ ok: false, ensino: expect.stringContaining("*Pergunta nova*") });
    expect(produtoCriado({ ...pedido, nome: "Oração dos sonhos" }, pricing, catalogo)).toMatchObject({ ok: false });
  });

  it("recusa campo forjado e o limite de criados", () => {
    expect(produtoCriado({ ...pedido, organization_id: "x" }, pricing, catalogo)).toMatchObject({ ok: false });
    const cheio = { ...pricing, extras: Array.from({ length: MAX_PRODUTOS_CRIADOS }, (_, i) => extra(`Criado ${i}`, 2700, { created_by_agent: true })) };
    expect(produtoCriado({ ...pedido, preco_cents: 2700 }, cheio, catalogo)).toMatchObject({ ok: false, ensino: expect.stringContaining("Não dá para criar") });
  });
});
