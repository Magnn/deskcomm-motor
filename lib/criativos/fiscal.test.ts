import { describe, expect, it } from "vitest";

import { fiscalizar, regrasParaOPrompt } from "./fiscal";

const regras = (t: string) => fiscalizar(t).map((a) => a.regra);

describe("fiscalizar — as regras que derrubam conta na Meta", () => {
  it("atributo pessoal", () => {
    expect(regras("Você está sozinha de novo?")).toContain("atributo_pessoal");
    expect(regras("Você anda muito ansiosa com dinheiro")).toContain("atributo_pessoal");
  });
  it("resultado garantido e prazo de resultado", () => {
    expect(regras("Resultado garantido ou seu dinheiro de volta")).toContain("resultado_garantido");
    expect(regras("Ele volta em 7 dias")).toContain("prazo_de_resultado");
    expect(regras("Emagreça até 10 kg em 30 dias")).toContain("prazo_de_resultado");
  });
  it("amarração, cura, antes e depois, dinheiro fácil", () => {
    expect(regras("Faço ele voltar pra você")).toContain("amarracao");
    expect(regras("Cura a ansiedade de vez")).toContain("cura_e_saude");
    expect(regras("Veja o antes e depois")).toContain("antes_e_depois");
    expect(regras("Ganhe R$ 500 por dia")).toContain("dinheiro_facil");
  });
  it("aviso não é bloqueio", () => {
    const [a] = fiscalizar("Só hoje com desconto");
    expect(a?.gravidade).toBe("aviso");
  });
  it("texto limpo passa", () => {
    expect(fiscalizar("Uma leitura de tarô para entender o que está acontecendo na sua relação. A resposta chega hoje.")).toEqual([]);
    expect(fiscalizar("Para quem quer entender por que a relação esfriou")).toEqual([]);
  });
  it("o prompt carrega todas as regras", () => expect(regrasParaOPrompt()).toMatch(/atributo_pessoal[\s\S]*urgencia_falsa/));
});
