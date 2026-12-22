import { describe, expect, it } from "vitest";

import { entradaImediata } from "./estado-da-negociacao";
import { pricingSchema } from "./tipos";

// A escada da Cigana: R$ 130 de venda, degraus 100/60/50, entrada mínima de R$ 10.
const link = (v: number) => ({ price_cents: v, product_links: [{ name: "Desbloqueio dos Caminhos", url: `https://pay.exemplo.com.br/v${v}` }] });
const PRICING = pricingSchema.parse({ enabled: true, list_price_cents: 13000, min_down_payment_cents: 1000, steps: [link(10000), link(6000), link(5000)] });
const m = (direction: "inbound" | "outbound", body: string) => ({ direction, body });
const PRECO = m("outbound", "O seu trabalho é o *Desbloqueio dos Caminhos*, *R$ 130*, uma vez só.");

describe("entrada dita em percentual — 22/12/2026", () => {
  it("⭐ Clarice: 'Só se fosse 50%' depois de 'quanto você tem hoje?' é entrada da metade", () => {
    const conversa = [
      PRECO,
      m("inbound", "Faz um pouco mais em conta"),
      m("outbound", "Clarice, esse é o valor do trabalho e ele não tem desconto, meu bem."),
      m("outbound", "Me diz com franqueza: quanto você tem hoje pra colocar aqui?"),
      m("inbound", "Obrigado pelo seu carinho atendimento"),
      m("inbound", "Mas de momento nao esta no meu orçamento"),
      m("inbound", "So se foce 50%"),
    ];
    expect(entradaImediata(PRICING, conversa)).toEqual({ entradaCents: 6500, restanteCents: 6500 });
  });

  it("outro percentual vale pela mesma conta, arredondado para cima em reais", () => {
    expect(entradaImediata(PRICING, [PRECO, m("inbound", "consigo pagar 30% hoje")])).toEqual({ entradaCents: 3900, restanteCents: 9100 });
  });

  it("percentual que é pergunta sobre a leitura não é entrada", () => {
    expect(entradaImediata(PRICING, [PRECO, m("inbound", "tem 50% de chance dele voltar?")])).toBeNull();
    expect(entradaImediata(PRICING, [PRECO, m("inbound", "vc tem 100% de certeza?")])).toBeNull();
  });
});
