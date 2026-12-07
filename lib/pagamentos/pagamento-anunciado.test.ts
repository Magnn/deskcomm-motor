import { describe, expect, it } from "vitest";

import { anunciaPagamentoRecebido, pagamentoNaoConfere, ultimaCobrancaOuOferta } from "./pagamento-anunciado";

describe("pagamento anunciado sem pagamento (07/12/2026)", () => {
  it("reconhece a afirmação de que caiu", () => {
    for (const f of [
      "Já caiu aqui o seu Pix, Darcy. Então é agora: deixa eu olhar essa pergunta.",
      "Caiu aqui, Darcy, recebi o seu Pix.",
      "Selma, caiu aqui o seu Pix de *R$ 80*. Que bênção.",
      "Chegou aqui a confirmação do cartão, Darcy.",
      "Seu pagamento já entrou, meu bem.",
    ]) expect(anunciaPagamentoRecebido(f), f).toBe(true);
  });

  it("espera, pergunta e negação não são afirmação", () => {
    for (const f of [
      "Assim que cair aqui eu já te passo a segunda noite.",
      "Ainda não caiu nada aqui, me manda o comprovante?",
      "Quando o Pix chegar eu abro a mesa.",
      "Caiu aí no seu app?",
      "Me manda o comprovante que eu confiro o pagamento.",
    ]) expect(anunciaPagamentoRecebido(f), f).toBe(false);
  });

  it("o pagamento tem de ser mais novo que a última cobrança ou oferta", () => {
    const falas = [
      { direction: "outbound", body: "A leitura é *R$ 27*.", sent_at: "2026-12-07T20:57:01Z" },
      { direction: "inbound", body: "Sim", sent_at: "2026-12-07T20:57:46Z" },
      { direction: "outbound", body: "Pra abrir a mesa de novo são *R$ 27*. Quer que eu abra?", sent_at: "2026-12-07T21:11:38Z" },
      { direction: "inbound", body: "Pode abrir vou mandar agora", sent_at: "2026-12-07T21:14:19Z" },
    ];
    const ultimaCobranca = ultimaCobrancaOuOferta(falas);
    expect(ultimaCobranca?.toISOString()).toBe("2026-12-07T21:11:38.000Z");
    // Darcy: pagou 17:59 (20:59Z), a oferta nova saiu 18:11 — o pagamento é velho.
    expect(pagamentoNaoConfere({ ultimoPagamento: new Date("2026-12-07T20:59:00Z"), ultimaCobranca, comprovanteConfirmado: false })).toBe(true);
    expect(pagamentoNaoConfere({ ultimoPagamento: new Date("2026-12-07T21:16:00Z"), ultimaCobranca, comprovanteConfirmado: false })).toBe(false);
    expect(pagamentoNaoConfere({ ultimoPagamento: null, ultimaCobranca, comprovanteConfirmado: true })).toBe(false);
    expect(pagamentoNaoConfere({ ultimoPagamento: null, ultimaCobranca: null, comprovanteConfirmado: false })).toBe(true);
  });
});
