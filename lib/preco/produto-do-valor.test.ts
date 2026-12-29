import { describe, expect, it } from "vitest";

import { produtoNomeadoDoValor } from "./produto-do-valor";

const liberdade = { nomes: ["Liberdade dos Vícios"], id: "liberdade" };
const limpeza = { nomes: ["Limpeza e Proteção"], id: "limpeza" };
const abrindo = { nomes: ["Abrindo o Coração"], id: "abrindo" };
const oracao = { nomes: ["Oração dos Sonhos"], id: "oracao" };

describe("produtoNomeadoDoValor", () => {
  it("caso de 28/12: o boleto que nomeia o Limpeza e Proteção não vira Liberdade dos Vícios", () => {
    const corpo = "Prontinho: o boleto do *Limpeza e Proteção* de *R$ 130* saiu logo acima.\n\n[[BOLETO: 130 | Fulana | 0 | 0]]";
    expect(produtoNomeadoDoValor([liberdade, limpeza], corpo, [])?.id).toBe("limpeza");
  });

  it("resposta sem nome: vale a mensagem nossa mais nova que nomeia um candidato", () => {
    const mensagens = [
      { direction: "outbound", body: "A *Oração dos Sonhos* fica R$ 35, pagamento único." },
      { direction: "inbound", body: "Bota o boleto do 35" },
      { direction: "outbound", body: "Você paga o boleto do Limpeza e Proteção na lotérica." },
    ];
    expect(produtoNomeadoDoValor([abrindo, oracao], "É só pagar junto com o outro.", mensagens)?.id).toBe("oracao");
  });

  it("a fala dela não conta: só o que nós oferecemos", () => {
    const mensagens = [{ direction: "inbound", body: "quero o Abrindo o Coração" }];
    expect(produtoNomeadoDoValor([abrindo, oracao], "Pronto.", mensagens)).toBeNull();
  });

  it("dois nomes na mesma fala: vence o que vem por último", () => {
    const corpo = "Em vez do Abrindo o Coração, fica a Oração dos Sonhos.";
    expect(produtoNomeadoDoValor([abrindo, oracao], corpo, [])?.id).toBe("oracao");
  });

  it("ninguém nomeado: null, e quem chama mantém o padrão", () => {
    expect(produtoNomeadoDoValor([abrindo, oracao], "Seu boleto está pronto.", [])).toBeNull();
    expect(produtoNomeadoDoValor([], "Oração dos Sonhos", [])).toBeNull();
  });
});
