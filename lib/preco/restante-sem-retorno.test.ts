import { describe, expect, it } from "vitest";

import { restanteSemRetorno } from "./restante";

const TRABALHOS = ["Abertura do Coração", "Limpeza e Proteção"];
const DEGRAUS = [10000, 6000, 5000];
const c = (produto: string | null, centavos: number, extra: string | null = null) => ({ produto, centavos, extra });

describe("restante de quem pagou a entrada sem dia marcado (09/12/2026)", () => {
  it("⭐ entrada de 30 num trabalho de 130 deixa 100 em aberto", () => {
    expect(restanteSemRetorno([c("Abertura do Coração", 3000)], TRABALHOS, 13000, DEGRAUS)).toBe(10000);
    expect(restanteSemRetorno([c("Trabalho espiritual", 3000)], TRABALHOS, 13000, DEGRAUS)).toBe(10000);
  });
  it("valor de degrau é venda fechada, e o valor cheio não deixa restante", () => {
    expect(restanteSemRetorno([c("Abertura do Coração", 6000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
    expect(restanteSemRetorno([c("Abertura do Coração", 13000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
  });
  it("entrada mais Pix avulso que completa, ou o Pix do restante, quitam", () => {
    expect(restanteSemRetorno([c("Abertura do Coração", 3000), c("Pix pela chave (ver o que liberar)", 10000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
    expect(restanteSemRetorno([c("Abertura do Coração", 3000), c(null, 10000, "restante")], TRABALHOS, 13000, DEGRAUS)).toBeNull();
  });
  it("⭐ quem só comprou produto avulso não deve restante de trabalho", () => {
    expect(restanteSemRetorno([c("Oração dos Sonhos", 3500)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
    expect(restanteSemRetorno([c("Pix pela chave (ver o que liberar)", 3000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
  });
});
