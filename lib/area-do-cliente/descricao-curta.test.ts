import { describe, expect, it } from "vitest";

import { descricaoCurta } from "./descricao-curta";

describe("descricaoCurta", () => {
  it("guarda frases inteiras até o teto", () => {
    const t = "Primeira frase curta. Segunda frase também curta. " + "Terceira ".repeat(30) + "fim.";
    expect(descricaoCurta(t)).toBe("Primeira frase curta. Segunda frase também curta.");
  });
  it("frase única longa demais é cortada com reticências, dentro do teto", () => {
    const d = descricaoCurta("a".repeat(300));
    expect(d.length).toBeLessThanOrEqual(160);
    expect(d.endsWith("…")).toBe(true);
  });
  it("texto curto sem ponto volta inteiro", () => {
    expect(descricaoCurta("Sem ponto final")).toBe("Sem ponto final");
  });
});
