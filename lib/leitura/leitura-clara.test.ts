/** A leitura paga responde à pergunta, e quem não entendeu recebe explicação antes de qualquer oferta (01/01/2027). */
import { describe, expect, it } from "vitest";

import { blocoDaLeitura, pediuExplicacao } from "./bloco-do-prompt";
import type { PassoDaLeitura } from "./estado-da-leitura";
import { sortearCartas } from "./sorteio";

const ela = (body: string) => ({ direction: "inbound", body });
const cartas = sortearCartas("semente", [1, 5, 7, 17, 21]);
const PAGA = { nome: "Leitura Completa" };
const resposta: PassoDaLeitura = { passo: "causa_raiz", cartas };
const fim: PassoDaLeitura = { passo: "encerrada", cartas };

describe("pediuExplicacao", () => {
  it.each(["Não entendi nada", "nao to entendendo", "me manda um áudio me espricando", "Manda um áudio aqui explicando por favor", "quero meu dinheiro de volta", "Mais uma vez fui enganado"])("sim: %s", (t) => {
    expect(pediuExplicacao([ela(t), ela("😭")])).toBe(true);
  });
  it.each(["Entendi", "sim", "obrigada", "quero o Pix", "e se ele voltar?"])("não: %s", (t) => {
    expect(pediuExplicacao([ela(t)])).toBe(false);
  });
  it("depois que ela diz que entendeu, a venda volta", () => {
    expect(pediuExplicacao([ela("não entendi"), ela("agora entendi, obrigada")])).toBe(false);
  });
  it("a fala da agente não conta", () => {
    expect(pediuExplicacao([{ direction: "outbound", body: "Não entendeu? Eu explico" }])).toBe(false);
  });
});

describe("bloco da leitura paga", () => {
  it("a resposta começa pela pergunta dela e, sem dúvida no ar, segue sugerindo a próxima", () => {
    const bloco = blocoDaLeitura(resposta, PAGA);
    expect(bloco).toContain("O primeiro balão é a resposta direta");
    expect(bloco).toContain("SUGIRA UMA pergunta nova");
  });
  it("⭐ quem não entendeu recebe a explicação sem oferta, na resposta e depois dela", () => {
    for (const passo of [resposta, fim]) {
      const bloco = blocoDaLeitura(passo, PAGA, false, true);
      expect(bloco).toContain("ELA NÃO ENTENDEU A LEITURA QUE PAGOU");
      expect(bloco).not.toContain("SUGIRA UMA pergunta nova");
    }
  });
  it("a leitura grátis não muda", () => {
    expect(blocoDaLeitura(resposta, null, false, true)).toBe(blocoDaLeitura(resposta));
  });
});
