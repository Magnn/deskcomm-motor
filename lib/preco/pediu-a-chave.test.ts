import { describe, expect, it } from "vitest";

import { emPausaDaOferta } from "./pausa-da-oferta";
import { blocoDoPedidoDaChave, complementoDaChave, falaPedeAChave, pediuAChave } from "./pediu-a-chave";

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

describe("a chave sai mesmo quando o modelo não a manda (07/12/2026)", () => {
  const BASE = { pediu: true, corpo: "Selma, tô aqui. Deixa eu conferir aqui o seu restante e já te mando.", cobrancaJaSaiuNoTurno: false, restante: false, entrada: false, chave: { chave: "69993677810", titular: "Fulana" } };

  it("restante combinado: a marca do restante, que vira a chave com o valor", () => {
    expect(complementoDaChave({ ...BASE, restante: true })).toBe("[[PIX: Restante]]");
  });

  it("entrada no valor dela: a marca da entrada", () => {
    expect(complementoDaChave({ ...BASE, entrada: true })).toBe("[[PIX: Entrada]]");
  });

  it("fora disso: a chave sozinha num balão, com o titular", () => {
    const c = complementoDaChave(BASE)!;
    expect(c.split("\n\n")).toContain("69993677810");
    expect(c).toContain("Fulana");
  });

  it("não acrescenta quando ela não pediu, a resposta já cobra ou a cobrança já saiu no turno", () => {
    expect(complementoDaChave({ ...BASE, pediu: false })).toBeNull();
    expect(complementoDaChave({ ...BASE, corpo: "Aqui está:\n\n[[PIX: Restante]]", restante: true })).toBeNull();
    expect(complementoDaChave({ ...BASE, corpo: "Copia:\n\n69993677810\n\nNo nome de Fulana" })).toBeNull();
    expect(complementoDaChave({ ...BASE, cobrancaJaSaiuNoTurno: true })).toBeNull();
    expect(complementoDaChave({ ...BASE, chave: null })).toBeNull();
  });
});

describe("link de cartão sozinho não é a chave que ela pediu (07/12/2026)", () => {
  const BASE = { pediu: true, cobrancaJaSaiuNoTurno: false, restante: false, entrada: false, chave: { chave: "69993677810", titular: "Fulana" } };
  const SO_LINK = "Pra pagar no cartão de crédito, valor *R$ 27*, é por este link: https://buy.stripe.com/abc";

  it("pediu a chave e veio só o link: o sistema acrescenta a chave", () => {
    expect(complementoDaChave({ ...BASE, corpo: SO_LINK })).toContain("69993677810");
  });

  it("pediu cartão: o link basta", () => {
    expect(complementoDaChave({ ...BASE, corpo: SO_LINK, pediuCartao: true })).toBeNull();
  });
});

describe("a mensagem pronta do remarketing é o sim (14/12/2026)", () => {
  it("\"Quero a minha Leitura Completa\" pede a chave", () => {
    expect(falaPedeAChave("Quero a minha Leitura Completa")).toBe(true);
    expect(falaPedeAChave("Quero leitura completa")).toBe(true);
  });
  it("falar da leitura sem pedir não conta", () => expect(falaPedeAChave("o que é a leitura completa?")).toBe(false));
});
