import { describe, expect, it } from "vitest";

import {
  blocoDosDadosDoCliente,
  cidadeParaAPlataforma,
  dadosQueFaltam,
  dadosValidos,
  ESPERA_PELOS_DADOS_MS,
  esperarPelosDados,
  jaPediuOsDados,
  paragrafoDoPedidoDosDados,
} from "./dados-do-cliente";
import { emailDaMensagem } from "./identidade-do-cliente";

const HOJE = new Date("2026-12-01T12:00:00Z");

describe("dados de quem pagou (01/12/2026: nota da Compra 5,6/10, e-mail em 0%)", () => {
  it("valida campo a campo e recusa o que veio fora do formato", () => {
    expect(dadosValidos({ email: " Ana@Exemplo.com ", nascimento: "29/04/1972", cidade: "São Paulo!", uf: "SP", cep: "01310-100" }, HOJE)).toEqual({
      dados: { email: "ana@exemplo.com", nascimento: "1972-04-29", cidade: "São Paulo", uf: "sp", cep: "01310100" },
      recusados: [],
    });
    expect(dadosValidos({ email: "ana@", nascimento: "31/02/1980", uf: "XX", cep: "123" }, HOJE)).toEqual({
      dados: {},
      recusados: ["email", "nascimento", "uf", "cep"],
    });
    expect(dadosValidos("lixo", HOJE)).toEqual({ dados: {}, recusados: [] });
  });

  it("pede só o que falta, uma vez", () => {
    expect(dadosQueFaltam({ email: "a@b.co", nascimento: null, cidade: "Rio", cep: null })).toEqual(["nascimento", "cep"]);
    expect(blocoDosDadosDoCliente([], false)).toBe("");
    const pedir = blocoDosDadosDoCliente(["email", "cep"], false);
    expect(pedir).toContain("vai anexado pelo sistema");
    // O pedido sai pelo código (02/12: 0 de 29 vendas tinham ouvido o pedido quando dependia do modelo).
    expect(paragrafoDoPedidoDosDados(["email", "nascimento", "cidade", "cep"])).toContain("e-mail, data de nascimento, cidade e estado e CEP.");
    expect(paragrafoDoPedidoDosDados(["cep"])).toContain("por favor: CEP.");
    expect(jaPediuOsDados([paragrafoDoPedidoDosDados(["email"])])).toBe(true);
    expect(jaPediuOsDados([paragrafoDoPedidoDosDados(["nascimento"])])).toBe(true);
    expect(pedir).toContain("registrar_dados_do_cliente");
    expect(blocoDosDadosDoCliente(["email"], true)).toContain("Não peça de novo");
    expect(jaPediuOsDados(["Me passa seu e-mail e CEP?"])).toBe(true);
    expect(jaPediuOsDados(["Pagamento confirmado!"])).toBe(false);
  });

  it("a compra espera o e-mail até 90 min depois da venda, e não mais", () => {
    const venda = new Date(HOJE.getTime() - 10 * 60_000);
    expect(esperarPelosDados({ email: null }, venda, HOJE)?.getTime()).toBe(venda.getTime() + ESPERA_PELOS_DADOS_MS);
    expect(esperarPelosDados({ email: "a@b.co" }, venda, HOJE)).toBeNull();
    expect(esperarPelosDados({ email: null }, new Date(HOJE.getTime() - ESPERA_PELOS_DADOS_MS), HOJE)).toBeNull();
  });

  it("cidade no formato da plataforma e e-mail tirado da mensagem dela", () => {
    expect(cidadeParaAPlataforma("São José dos Campos")).toBe("saojosedoscampos");
    expect(emailDaMensagem("meu email é Maria.Silva@gmail.com obrigada")).toBe("maria.silva@gmail.com");
    expect(emailDaMensagem("não tenho email")).toBeNull();
  });
});

describe("a compra confere os dados de 5 em 5 minutos (02/12/2026)", () => {
  it("volta em 5 min, sem passar do fim da espera", async () => {
    const { proximaConferenciaDosDados } = await import("./dados-do-cliente");
    const agora = new Date("2026-12-02T17:00:00Z");
    expect(proximaConferenciaDosDados(new Date("2026-12-02T17:30:00Z"), agora).toISOString()).toBe("2026-12-02T17:05:00.000Z");
    expect(proximaConferenciaDosDados(new Date("2026-12-02T17:02:00Z"), agora).toISOString()).toBe("2026-12-02T17:02:00.000Z");
  });
});

describe("nome completo de quem pagou (10/12/2026: sobrenome em 33% das compras)", () => {
  it("sem sobrenome conhecido, o nome completo entra primeiro no pedido", () =>
    expect(dadosQueFaltam({ sobrenome: null, email: "a@b.com", nascimento: "1990-01-01", cidade: "x", cep: "1" })).toEqual(["nome"]));
  it("sobrenome não informado (undefined) não pede", () =>
    expect(dadosQueFaltam({ email: "a@b.com", nascimento: "1990-01-01", cidade: "x", cep: "1" })).toEqual([]));
  it("nome de uma palavra é recusado; com sobrenome é gravado limpo", () => {
    expect(dadosValidos({ nome: "Maria" }).recusados).toContain("nome");
    expect(dadosValidos({ nome: "  Maria  da Silva 🙏" }).dados.nome).toBe("Maria da Silva");
  });
  it("o parágrafo pede o nome completo", () => expect(paragrafoDoPedidoDosDados(["nome", "email"])).toContain("nome completo e e-mail"));
});
