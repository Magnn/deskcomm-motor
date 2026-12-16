/**
 * Recompensas da área: os dias seguidos com a carta (com um dia perdoado a cada 7) e o presente a cada 7 dias, uma vez.
 */
import { describe, expect, it } from "vitest";

import { completouSeteDias, sequenciaDeDias } from "@/lib/area-do-cliente/recompensas";

const dias = (...d: string[]) => d.map((x) => `2026-12-${x}`);

describe("dias seguidos com a carta", () => {
  it("conta de hoje para trás; sem hoje, conta até ontem (ainda dá para manter)", () => {
    expect(sequenciaDeDias(dias("13", "14", "15"), "2026-12-15")).toMatchObject({ seguidos: 3, hojeFeito: true });
    expect(sequenciaDeDias(dias("13", "14"), "2026-12-15")).toMatchObject({ seguidos: 2, hojeFeito: false });
    expect(sequenciaDeDias(dias("12", "13"), "2026-12-15").seguidos).toBe(0);
  });

  it("perdoa um dia de falta (a vela de reserva), mas não dois seguidos", () => {
    expect(sequenciaDeDias(dias("11", "12", "14", "15"), "2026-12-15").seguidos).toBe(4);
    expect(sequenciaDeDias(dias("10", "11", "14", "15"), "2026-12-15").seguidos).toBe(2);
  });

  it("repetido não infla; o presente sai só no dia em que fecha 7", () => {
    const sete = sequenciaDeDias(dias("09", "10", "11", "12", "13", "14", "15", "15"), "2026-12-15");
    expect(sete.seguidos).toBe(7);
    expect(completouSeteDias(sete)).toBe(true);
    expect(completouSeteDias(sequenciaDeDias(dias("09", "10", "11", "12", "13", "14"), "2026-12-15"))).toBe(false);
  });
});
