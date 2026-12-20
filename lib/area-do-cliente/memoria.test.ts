import { describe, expect, it } from "vitest";

import { O_QUE_ESQUECER, nadaGuardado, type MemoriaDaGuia } from "./memoria";

const vazia: MemoriaDaGuia = { nascimento: null, foco: null, oQuePesa: null, leituras: [], mao: null, quizzes: [], sinastrias: [], sinais: 0, anotacoes: 0, resumo: false };

describe("o que a guia lembra", () => {
  it("vazia só quando não há nada de nenhuma fonte", () => {
    expect(nadaGuardado(vazia)).toBe(true);
    expect(nadaGuardado({ ...vazia, oQuePesa: "   " })).toBe(true);
    expect(nadaGuardado({ ...vazia, anotacoes: 3 })).toBe(false);
    expect(nadaGuardado({ ...vazia, resumo: true })).toBe(false);
    expect(nadaGuardado({ ...vazia, sinais: 1 })).toBe(false);
    expect(nadaGuardado({ ...vazia, quizzes: [{ quando: "2026-12-01", tipo: "par" }] })).toBe(false);
  });

  it("o que dá para esquecer é fechado (o diário nunca entra)", () => {
    expect([...O_QUE_ESQUECER]).toEqual(["o_que_pesa", "sinais", "conversa"]);
  });
});
