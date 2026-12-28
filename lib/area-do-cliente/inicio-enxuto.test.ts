import { describe, expect, it } from "vitest";

import { blocosDoHoje, naProvaDoAvisoPrimeiro, naProvaDoInicioEnxuto } from "./hoje";
import { naProvaDaManha } from "./manha";

const ids = Array.from({ length: 2000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

describe("início enxuto", () => {
  it("sorteio fixo pelo contato, perto da metade, e independente do teste da manhã", () => {
    expect(naProvaDoInicioEnxuto(ids[0]!)).toBe(naProvaDoInicioEnxuto(ids[0]!));
    const na = ids.filter(naProvaDoInicioEnxuto);
    expect(na.length / ids.length).toBeGreaterThan(0.45);
    expect(na.length / ids.length).toBeLessThan(0.55);
    const ambos = na.filter(naProvaDaManha).length;
    expect(ambos / na.length).toBeGreaterThan(0.4);
    expect(ambos / na.length).toBeLessThan(0.6);
  });

  it("aviso primeiro: sorteio perto da metade e independente do início enxuto", () => {
    const na = ids.filter(naProvaDoAvisoPrimeiro);
    expect(na.length / ids.length).toBeGreaterThan(0.45);
    expect(na.length / ids.length).toBeLessThan(0.55);
    const ambos = na.filter(naProvaDoInicioEnxuto).length;
    expect(ambos / na.length).toBeGreaterThan(0.4);
    expect(ambos / na.length).toBeLessThan(0.6);
  });

  it("o recado vence, depois os sinais; sem nada, nada em evidência", () => {
    const nada = { recado: false, sinais: false, lembranca: false, convites: false, vela: false };
    expect(blocosDoHoje({ ...nada, vela: true, sinais: true, recado: true })).toEqual({ principal: "recado", mais: ["sinais", "vela"] });
    expect(blocosDoHoje({ ...nada, lembranca: true, sinais: true })).toEqual({ principal: "sinais", mais: ["lembranca"] });
    expect(blocosDoHoje(nada)).toEqual({ principal: null, mais: [] });
  });
});
