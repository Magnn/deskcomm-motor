import { describe, expect, it } from "vitest";

import { valoresDitos } from "@/lib/vigia/leitura";
import { DETECTORES, vigiar } from "@/lib/vigia/registro";
import { CASOS, PRECO_DOS_CASOS } from "../vigia/casos";

describe("vigia — cada caso é achado só pelo detector dele", () => {
  for (const caso of CASOS) {
    it(caso.nome, () => {
      const achados = [...new Set(vigiar(caso.mensagens, PRECO_DOS_CASOS).map((a) => a.detector))];
      expect(achados).toEqual(caso.detector === null ? [] : [caso.detector]);
    });
  }

  it("todo detector registrado tem pelo menos um caso", () => {
    const comCaso = new Set(CASOS.map((c) => c.detector));
    for (const d of DETECTORES) expect(comCaso.has(d.id), d.id).toBe(true);
  });

  it("ids únicos e dono declarado", () => {
    expect(new Set(DETECTORES.map((d) => d.id)).size).toBe(DETECTORES.length);
    for (const d of DETECTORES) expect(d.dono.length).toBeGreaterThan(5);
  });
});

describe("vigia — leitura própria do valor", () => {
  it("lê como a pessoa escreve", () => {
    expect(valoresDitos("Consigo 20: 00 reais hoje")).toEqual([20]);
    expect(valoresDitos("E trinta Reais")).toEqual([30]);
    expect(valoresDitos("vinte e cinco")).toEqual([25]);
    expect(valoresDitos("R$ 50,00")).toEqual([50]);
  });
  it("idade, data e hora ficam fora", () => {
    expect(valoresDitos("tenho 45 anos")).toEqual([]);
    expect(valoresDitos("dia 20")).toEqual([]);
    expect(valoresDitos("às 15")).toEqual([]);
  });
});
