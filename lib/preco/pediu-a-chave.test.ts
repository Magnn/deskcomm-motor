import { describe, expect, it } from "vitest";

import { emPausaDaOferta } from "./pausa-da-oferta";
import { blocoDoPedidoDaChave, falaPedeAChave, pediuAChave } from "./pediu-a-chave";

describe("ela pediu a chave: a cobrança sai, mesmo que já tenha saído (01/12/2026)", () => {
  it("lê os pedidos reais de 29/11 e 30/11", () => {
    for (const f of [
      "Apaguei nossa conversa,favor mandar a chave do Pix. Obrigada Desculpe",
      "Por favor, mandar a chave do pix,eu apaguei para ninguém ver!!!",
      "Manda a chave do pix,por favor.",
      "Qual é o Pix",
      "Passa seu pix",
      "me manda o pix de novo",
    ]) {
      expect(falaPedeAChave(f), f).toBe(true);
    }
  });

  it("não confunde com quem diz que não pode pagar", () => {
    for (const f of ["Nao posso passar pix", "não tenho pix, tenho que pedir pra minha filha", "o pix é caro?"]) {
      expect(falaPedeAChave(f), f).toBe(false);
    }
  });

  it("vale a rodada dela, desde a nossa última mensagem", () => {
    const a = { direction: "outbound", body: "O combinado do dia 4 segue de pé." };
    expect(pediuAChave([a, { direction: "inbound", body: "Combinado" }, { direction: "inbound", body: "Manda a chave do pix" }])).toBe(true);
    expect(pediuAChave([{ direction: "inbound", body: "Manda a chave do pix" }, a])).toBe(false);
  });

  it("o pedido da chave acaba a pausa do 'sem dinheiro'", () => {
    const agora = new Date("2026-11-29T22:00:00Z");
    const semDinheiro = { direction: "inbound", body: "Não tenho condições financeiras, vivo só com um salário mínimo", sent_at: "2026-11-29T21:39:00Z" };
    expect(emPausaDaOferta([semDinheiro], agora)).toBe(true);
    expect(emPausaDaOferta([semDinheiro, { direction: "inbound", body: "Manda a chave do pix, por favor.", sent_at: "2026-11-29T21:51:00Z" }], agora)).toBe(false);
  });

  it("o bloco manda cobrar agora e vence o combinado", () => {
    expect(blocoDoPedidoDaChave(false)).toBe("");
    const b = blocoDoPedidoDaChave(true);
    expect(b).toContain("VALE ACIMA DA PAUSA DA VENDA E DE QUALQUER COMBINADO");
    expect(b).toContain("mesmo que a chave já tenha saído antes");
  });
});
