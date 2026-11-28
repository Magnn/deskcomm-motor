import { describe, expect, it } from "vitest";
import { BOTOES_DE_CONTINUAR_OU_PARAR, ehSaidaDoAtendimento, separarBotoesDaMarca } from "./botoes-de-resposta";

describe("botões pela marca do agente", () => {
  it("tira a marca do texto e devolve os botões", () => {
    expect(separarBotoesDaMarca("Você prefere pagar no Pix ou no cartão?\n[[BOTOES: Pix | Cartão]]")).toEqual({
      texto: "Você prefere pagar no Pix ou no cartão?",
      botoes: [{ id: "opcao_1", title: "Pix" }, { id: "opcao_2", title: "Cartão" }],
    });
  });

  it("corta em 20 caracteres, tira repetido e fica com no máximo 3; aceita BOTÕES", () => {
    const r = separarBotoesDaMarca("Quer? [[BOTÕES: Sim, quero muito que você abra | sim, quero muito que você abra | B | C | D]]");
    expect(r.texto).toBe("Quer?");
    expect(r.botoes?.map((b) => b.title)).toEqual(["Sim, quero muito que", "B", "C"]);
  });

  it("sem marca, nada muda; só a saída do atendimento é saída", () => {
    expect(separarBotoesDaMarca("Oi, meu bem.")).toEqual({ texto: "Oi, meu bem.", botoes: null });
    expect(ehSaidaDoAtendimento(BOTOES_DE_CONTINUAR_OU_PARAR)).toBe(true);
    expect(ehSaidaDoAtendimento([{ id: "opcao_1", title: "Pix" }])).toBe(false);
  });
});
