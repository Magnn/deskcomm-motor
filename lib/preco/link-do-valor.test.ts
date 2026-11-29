import { describe, expect, it } from "vitest";

import { valorCombinadoNaConversa } from "./estado-da-negociacao";
import { linkDoValorPrometido } from "./link-do-valor";
import { pricingSchema } from "./tipos";

const L = (nome: string, id: string) => ({ name: nome, url: `https://pay.exemplo.com.br/${id}` });
const pricing = pricingSchema.parse({
  enabled: true,
  list_price_cents: 6000,
  list_product_links: [L("Coração", "c60"), L("Caminhos", "k60")],
  steps: [{ price_cents: 5000, product_links: [L("Coração", "c50"), L("Caminhos", "k50")] }],
  post_sale: { enabled: true, price_cents: 3500, wait_hours: 0, product_links: [L("Oração", "oracao")] },
});
const ok = (r: ReturnType<typeof linkDoValorPrometido>) => {
  if ("recusa" in r) throw new Error(`recusou: ${r.recusa}`);
  return r;
};

describe("o link cobra o valor que a mensagem diz", () => {
  it("⭐ o caso medido: disse R$ 50 e mandou o link de R$ 60 do mesmo produto — troca pelo de R$ 50", () => {
    const r = ok(linkDoValorPrometido("Fica combinado por esses R$ 50. O link é este: https://pay.exemplo.com.br/k60", pricing));
    expect(r.corpo).toContain("https://pay.exemplo.com.br/k50");
    expect(r.corpo).not.toContain("k60");
    expect(r.trocas).toEqual([{ de: "pay.exemplo.com.br/k60", para: "pay.exemplo.com.br/k50", cents: 5000 }]);
  });

  it("⭐ o caso medido: link do site de pagamento que não está cadastrado (o do preço antigo) é recusado com a lista certa", () => {
    const r = linkDoValorPrometido("Pra você fica *R$ 60*, uma vez só. https://pay.exemplo.com.br/antigo130", pricing);
    expect("recusa" in r && r.recusa).toContain("não é um link de pagamento cadastrado");
    expect("recusa" in r && r.recusa).toContain("https://pay.exemplo.com.br/c60");
  });

  it("valor de referência não é o valor prometido: 'de R$ 130 por R$ 60' com o link de R$ 60 passa", () => {
    const corpo = "O valor de referência é R$ 130, pra você fica R$ 60. https://pay.exemplo.com.br/c60";
    expect(ok(linkDoValorPrometido(corpo, pricing))).toEqual({ corpo, trocas: [] });
  });

  it("defendeu o valor cheio e ofereceu o degrau: vale o último valor dito", () => {
    const r = ok(linkDoValorPrometido("O valor é R$ 60, mas hoje consigo R$ 50 pra você. pay.exemplo.com.br/c60", pricing));
    expect(r.corpo).toContain("pay.exemplo.com.br/c50");
  });

  it("mensagem sem valor: o link cadastrado segue como está", () => {
    const corpo = "Segue o seu link de novo: https://pay.exemplo.com.br/c50";
    expect(ok(linkDoValorPrometido(corpo, pricing))).toEqual({ corpo, trocas: [] });
  });

  it("link de outra oferta da configuração e link de outro site passam sem conferência", () => {
    const corpo = "A Oração é por aqui: https://pay.exemplo.com.br/oracao e o meu perfil é https://instagram.com/cigana";
    expect(ok(linkDoValorPrometido(corpo, pricing))).toEqual({ corpo, trocas: [] });
  });

  it("sem links cadastrados para o produto, nada é conferido", () => {
    const semLinks = pricingSchema.parse({ enabled: true, list_price_cents: 6000 });
    const corpo = "Está por R$ 60: https://pay.exemplo.com.br/qualquer";
    expect(ok(linkDoValorPrometido(corpo, semLinks))).toEqual({ corpo, trocas: [] });
  });
});

describe("o valor dito no balão de cima vale para o link sozinho (22/11/2026)", () => {
  it("'é R$ 50' num balão e o link de R$ 60 no seguinte: troca pelo de R$ 50", () => {
    const r = ok(linkDoValorPrometido("https://pay.exemplo.com.br/k60", pricing, ["O seu *Caminhos* é *R$ 50*, uma vez só."]));
    expect(r.corpo).toContain("pay.exemplo.com.br/k50");
  });
  it("sem valor no turno, o link segue como está", () => {
    expect(ok(linkDoValorPrometido("https://pay.exemplo.com.br/k60", pricing, ["Que bom, meu bem."])).trocas).toHaveLength(0);
  });
});

describe("o degrau dito em turno anterior vale para o link sem valor (29/11/2026)", () => {
  it("⭐ o caso medido: 'fica R$ 50' no turno anterior, 'passa o pix' e só o link de R$ 60 — troca pelo de R$ 50", () => {
    const r = ok(linkDoValorPrometido("https://pay.exemplo.com.br/c60", pricing, [], 5000));
    expect(r.corpo).toContain("pay.exemplo.com.br/c50");
    expect(r.trocas).toEqual([{ de: "pay.exemplo.com.br/c60", para: "pay.exemplo.com.br/c50", cents: 5000 }]);
  });
  it("valor dito no turno vence o combinado de antes", () => {
    expect(ok(linkDoValorPrometido("Fica *R$ 60*. https://pay.exemplo.com.br/c60", pricing, [], 5000)).trocas).toHaveLength(0);
  });
  it("a conversa real: referência de mercado e degrau no mesmo balão, link de R$ 130 no turno seguinte", () => {
    const P = pricingSchema.parse({
      enabled: true,
      list_price_cents: 13000,
      list_product_links: [L("Abertura do Coração", "c130")],
      steps: [
        { price_cents: 10000, product_links: [L("Abertura do Coração", "c100")] },
        { price_cents: 6000, product_links: [L("Abertura do Coração", "c60")] },
      ],
    });
    const historico = [
      { direction: "outbound", body: "Um trabalho individual como esse costuma sair entre R$ 380 e R$ 600 por aí, meu bem. O seu fica em *R$ 100*, uma vez só, sem mensalidade." },
      { direction: "inbound", body: "Ta bom vamos fazer então" },
      { direction: "inbound", body: "Passa seu pix" },
    ];
    const r = ok(linkDoValorPrometido("https://pay.exemplo.com.br/c130", P, [], valorCombinadoNaConversa(P, historico)));
    expect(r.corpo).toBe("https://pay.exemplo.com.br/c100");
  });
  it("combinado que não é valor de link cadastrado é ignorado", () => {
    expect(ok(linkDoValorPrometido("https://pay.exemplo.com.br/c60", pricing, [], 4200)).trocas).toHaveLength(0);
  });
});
