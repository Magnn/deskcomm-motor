import { describe, expect, it } from "vitest";

import { naProvaDaPrimeiraSemana, naProvaDoAvisoPrimeiro, naProvaDoInicioEnxuto } from "./hoje";
import { PASSOS_DA_SEMANA, primeiraSemana, type PassoDaSemana } from "./primeira-semana";

const todos = Object.fromEntries(PASSOS_DA_SEMANA.map((s) => [s, true])) as Record<PassoDaSemana, boolean>;

describe("primeira semana", () => {
  it("um passo por dia de visita, na ordem, com o de amanhã", () => {
    const s = primeiraSemana({ diasDeVisita: 3, disponiveis: todos, feitos: { carta: true } })!;
    expect(s.dia).toBe(3);
    expect(s.total).toBe(7);
    expect(s.deHoje).toEqual({ passo: "diario", feito: false });
    expect(s.amanha).toBe("sinais");
    expect(s.completa).toBe(false);
  });

  it("o que não está ligado (ou pede compra) sai da lista e encurta a semana", () => {
    const s = primeiraSemana({ diasDeVisita: 5, disponiveis: { ...todos, vela: false, aviso: false }, feitos: {} })!;
    expect(s.total).toBe(5);
    expect(s.passos.map((x) => x.passo)).toEqual(["carta", "diario", "sinais", "mesa", "conversa"]);
    expect(s.deHoje.passo).toBe("conversa");
    expect(s.amanha).toBeNull();
  });

  it("passado o último dia, some; dia 0 conta como o primeiro", () => {
    expect(primeiraSemana({ diasDeVisita: 8, disponiveis: todos, feitos: {} })).toBeNull();
    expect(primeiraSemana({ diasDeVisita: 0, disponiveis: todos, feitos: {} })!.dia).toBe(1);
    expect(primeiraSemana({ diasDeVisita: 1, disponiveis: { ...todos, ...Object.fromEntries(PASSOS_DA_SEMANA.map((s) => [s, false])) }, feitos: {} })).toBeNull();
  });

  it("completa quando todos os passos ligados foram feitos", () => {
    const feitos = Object.fromEntries(PASSOS_DA_SEMANA.map((s) => [s, true]));
    expect(primeiraSemana({ diasDeVisita: 7, disponiveis: todos, feitos })!.completa).toBe(true);
  });

  it("sorteio perto da metade e independente dos outros testes do Hoje", () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const na = ids.filter(naProvaDaPrimeiraSemana);
    expect(na.length / ids.length).toBeGreaterThan(0.45);
    expect(na.length / ids.length).toBeLessThan(0.55);
    for (const outro of [naProvaDoInicioEnxuto, naProvaDoAvisoPrimeiro]) {
      const ambos = na.filter(outro).length / na.length;
      expect(ambos).toBeGreaterThan(0.4);
      expect(ambos).toBeLessThan(0.6);
    }
  });
});
