import { describe, expect, it } from "vitest";

import { semLinhaDeApoioRepetida } from "./linha-de-apoio";

describe("semLinhaDeApoioRepetida — o 188 uma vez, não em toda mensagem (14/12/2026)", () => {
  const corpo = "Eu sei, meu bem. Dói demais.\n\nSe a dor apertar, liga no 188, é de graça. Eu sigo aqui com você.";
  it("já dito nas últimas horas e sem risco de vida: a frase do 188 sai, o resto fica", () => {
    expect(semLinhaDeApoioRepetida(corpo, ["liga no 188 que é de graça"], false)).toEqual({
      corpo: "Eu sei, meu bem. Dói demais.\n\nEu sigo aqui com você.",
      retiradas: 1,
    });
  });
  it("primeira vez: vai", () => expect(semLinhaDeApoioRepetida(corpo, ["oi"], false).retiradas).toBe(0));
  it("com risco de vida recente: vai sempre", () => expect(semLinhaDeApoioRepetida(corpo, ["188"], true).retiradas).toBe(0));
  it("balão que era só o 188 vira vazio", () => expect(semLinhaDeApoioRepetida("Liga no 188.", ["CVV"], false).corpo).toBe(""));
});
