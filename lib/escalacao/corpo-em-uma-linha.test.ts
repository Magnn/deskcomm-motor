import { describe, expect, it } from "vitest";

import { corpoEmUmaLinha } from "./aviso-ao-suporte";

describe("corpoEmUmaLinha (variável de modelo do aviso à equipe)", () => {
  it("junta as linhas sem quebra, tabulação nem espaços seguidos", () => {
    const r = corpoEmUmaLinha("🧭 Piloto — 15/12\n\n14 dias:   gastou R$ 10\t\n• Subiria C1\n");
    expect(r).toBe("🧭 Piloto — 15/12 · 14 dias: gastou R$ 10 · • Subiria C1");
    expect(r).not.toMatch(/[\n\t]| {2,}/);
  });

  it("corta em 900 caracteres", () => {
    expect(corpoEmUmaLinha("x".repeat(2000))).toHaveLength(900);
  });
});
