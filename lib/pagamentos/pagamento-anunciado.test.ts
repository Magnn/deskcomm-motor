import { describe, expect, it } from "vitest";

import { abreAMesaAgora, anunciaPagamentoRecebido, pagamentoNaoConfere, ultimaCobrancaOuOferta } from "./pagamento-anunciado";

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

describe("abrir a mesa sem o pagamento cair (21/12/2026)", () => {
  it("reconhece a mesa aberta agora", () => {
    for (const f of [
      "Já abri a mesa do Joel com essa pergunta, e as cartas mostram o que você já repete em casa.",
      "Então eu abro essa mesa agora, Elaine, e olho com calma o que as cartas mostram sobre ele.",
      "Vou sim, Fran, e já vou. Abri a mesa da sua pergunta: o que o Valdionor sente por você.",
      "Que bênção, Marley. Então eu abro a mesa agora só pra essa pergunta que te tira o sono.",
      "Tô abrindo a sua mesa aqui, meu bem.",
    ]) expect(abreAMesaAgora(f), f).toBe(true);
  });

  it("promessa, oferta e a leitura grátis não são entrega", () => {
    for (const f of [
      "Assim que o Pix cair aqui, eu abro a mesa do Joel com a sua pergunta.",
      "Se quiser, eu abro a mesa agora pra você.",
      "Quando você quiser abrir a mesa só pra ela, é só me chamar aqui.",
      "Pra abrir as cartas só pra essa pergunta são *R$ 27*, uma vez só. Quer que eu abra agora?",
      "Eu abro a mesa só pra uma pergunta sua, por R$ 27.",
      "Respira fundo que a sua mesa está aberta. CARTA 1: *A Imperatriz* (carta número 3 da mesa).",
      "Deixa eu abrir a sua primeira carta.",
      "Me manda os 3 separados por espaço, cada um de 1 a 22, que eu abro a sua mesa agora.",
      "Fechou os três números, então eu abro a sua mesa agora. CARTA 1: *O Diabo* (carta número 8 da mesa).",
      "Eu já firmo a vela e abro a sua mesa agora, com os números 6, 13 e 14, pra sua pergunta sobre o Vinicius.",
      "A mesa da mágoa segue aqui comigo, e na segunda de manhã eu te chamo.",
    ]) expect(abreAMesaAgora(f), f).toBe(false);
  });
});
