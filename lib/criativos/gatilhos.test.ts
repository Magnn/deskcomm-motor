import { describe, expect, it } from "vitest";

import { blocoDaVariacao } from "./gerar";
import { GATILHOS, IDS_DOS_GATILHOS, gatilhosParaOPrompt, nomeDoGatilho } from "./gatilhos";

describe("gatilhos do estúdio (18/12/2026)", () => {
  it("cada gatilho tem id único, como usar e LIMITE; o prompt leva todos", () => {
    expect(new Set(IDS_DOS_GATILHOS).size).toBe(GATILHOS.length);
    for (const g of GATILHOS) {
      expect(g.limite.length).toBeGreaterThan(10);
      expect(gatilhosParaOPrompt()).toContain(`- ${g.id} — `);
    }
    expect(nomeDoGatilho("reciprocidade")).toBe("Reciprocidade");
    expect(nomeDoGatilho("inexistente")).toBe("inexistente");
  });

  it("gancho de desejo não deixa a personagem fingir ser cliente nem prometer desfecho", () => {
    const g = GATILHOS.find((x) => x.id === "gancho_de_desejo")!;
    expect(g.limite).toMatch(/cliente real/);
    expect(g.limite).toMatch(/garantido/);
  });

  it("identidade avisa a regra da Meta de atributo pessoal", () => {
    expect(GATILHOS.find((g) => g.id === "identidade")!.limite).toMatch(/atributo pessoal/);
  });
});

describe("variar um campeão", () => {
  const campeao = { anuncio: "123", titulo: "Sua primeira leitura é por minha conta", texto: "Linha 1\\nLinha 2\\nCorpo que vende", contatos: 300, compradores: 23, receitaCents: 363700 };
  it("⭐ o bloco manda manter o corpo, trocar o gancho e um gatilho por variação", () => {
    const b = blocoDaVariacao(campeao, 5);
    expect(b).toContain("NÃO crie ângulos novos");
    expect(b).toContain("R$ 3637 de 23 compradores");
    expect(b).toContain("Escreva 5 variações");
    expect(b).toMatch(/MANTENHA a oferta/);
    expect(b).toMatch(/gatilho principal DIFERENTE/);
    expect(b).toContain("Corpo que vende");
  });
  it("sem campeão (ou sem texto), nada muda", () => {
    expect(blocoDaVariacao(null, 4)).toBe("");
    expect(blocoDaVariacao({ ...campeao, texto: null }, 4)).toBe("");
  });
});
