import { describe, expect, it } from "vitest";

import { blocoDePreco } from "./bloco-do-prompt";
import { pricingSchema } from "./tipos";

// 05/12/2026: mais da metade das Aberturas do Coração saiu com desconto (R$ 20 a R$ 100). O braço do passo menor guarda o
// trabalho no valor de venda e oferece uma cobrança à parte do assunto dela onde a escada baixaria.
const degrau = (v: number) => ({ price_cents: v, product_links: [{ name: "Abertura do Coração", url: `https://pay.exemplo.com.br/v${v}` }] });
const PRICING = pricingSchema.parse({
  enabled: true,
  list_price_cents: 13000,
  min_down_payment_cents: 1000,
  steps: [degrau(10000), degrau(6000), degrau(5000)],
  teste_passo_menor: "passo-menor-2026-12-05",
});

describe("teste do passo menor", () => {
  it("o nome do teste atravessa o schema", () => {
    expect(PRICING.teste_passo_menor).toBe("passo-menor-2026-12-05");
  });

  it("⭐ onde a escada daria R$ 100, o passo menor guarda o trabalho em R$ 130 e oferece uma cobrança à parte", () => {
    const escada = blocoDePreco(PRICING, { reclamacoes: 2, reclamouAgora: true });
    expect(escada).toContain("R$ 100");

    const bloco = blocoDePreco(PRICING, { reclamacoes: 2, reclamouAgora: true, passoMenor: true });
    expect(bloco).toContain("O seu trabalho fica guardado em R$ 130");
    expect(bloco).toContain("UMA cobrança à parte");
    expect(bloco).not.toMatch(/R\$ (100|60|50)\b/);
    expect(bloco).not.toContain("Consigo fazer por");
  });

  it("quem recusou a entrada ouve o passo menor, e não só o 'não vou insistir'", () => {
    const bloco = blocoDePreco(PRICING, { reclamacoes: 2, reclamouAgora: true, entradaJaPerguntada: true, passoMenor: true });
    expect(bloco).toContain("Hoje dá pra começar com");
  });

  it("recusou o passo menor: porta aberta no valor de venda, sem valor menor nem outra cobrança", () => {
    for (const reclamacoes of [3, 4, 9]) {
      const bloco = blocoDePreco(PRICING, { reclamacoes, reclamouAgora: true, passoMenor: true });
      expect(bloco).toContain("não vou insistir hoje");
      expect(bloco).toContain("guardado em R$ 130");
      expect(bloco).not.toMatch(/R\$ (100|60|50)\b/);
    }
  });

  it("falando de outra coisa depois de reclamar: nenhum degrau em vigor", () => {
    const bloco = blocoDePreco(PRICING, { reclamacoes: 2, reclamouAgora: false, passoMenor: true });
    expect(bloco).toContain("O trabalho é R$ 130");
    expect(bloco).not.toMatch(/R\$ (100|60|50)\b/);
  });

  it("a pergunta da entrada (1ª reclamação) é a mesma nos dois braços; só o piso do trabalho muda", () => {
    const negociacao = (b: string) => b.split("\n").find((l) => l.startsWith("- NEGOCIAÇÃO"));
    const a = blocoDePreco(PRICING, { reclamacoes: 1, reclamouAgora: true });
    const b = blocoDePreco(PRICING, { reclamacoes: 1, reclamouAgora: true, passoMenor: true });
    expect(negociacao(b)).toBe(negociacao(a));
    expect(negociacao(b)).toContain("Quanto você consegue hoje: 30, 50 ou 80?");
    expect(a).toContain("NUNCA cite valor abaixo de R$ 50");
    expect(b).toContain("O trabalho NUNCA sai por menos de R$ 130");
  });
});
