import { describe, expect, it } from "vitest";

import { resumoDasCompras } from "./resumo-da-cliente";

const agora = new Date("2026-12-07T15:00:00Z");

describe("resumo da cliente", () => {
  it("soma cobranças, desconta devolução, acha a entrada e os dias em que ela compra", () => {
    const r = resumoDasCompras(
      [
        { event_type: "charge", amount_cents: 13000, occurred_at: "2026-11-30T23:30:00Z", produto: "Abertura do Coração" }, // seg 20:30 em SP
        { event_type: "charge", amount_cents: 2700, occurred_at: "2026-11-02T15:00:00Z", produto: "Pergunta" }, // seg
        { event_type: "charge", amount_cents: 5000, occurred_at: "2026-11-20T15:00:00Z", produto: null }, // sex
        { event_type: "refund", amount_cents: -2700, occurred_at: "2026-11-03T15:00:00Z", produto: null },
      ],
      agora,
    );
    expect(r.faturamento_cents).toBe(13000 + 2700 + 5000 - 2700);
    expect(r.compras).toBe(3);
    expect(r.entrada).toMatchObject({ produto: "Pergunta", valor_cents: 2700 });
    expect(r.ultima?.produto).toBe("Abertura do Coração");
    expect(r.dias_desde_a_ultima).toBe(6);
    expect(r.dias_da_semana).toEqual([{ dia: 1, compras: 2 }, { dia: 5, compras: 1 }]);
    expect(r.intervalo_medio_dias).toBe(14);
    expect(r.recentes[0]!.produto).toBe("Abertura do Coração");
  });

  it("sem compra: tudo vazio, sem inventar", () => {
    const r = resumoDasCompras([], agora);
    expect(r).toMatchObject({ faturamento_cents: 0, compras: 0, entrada: null, dias_desde_a_ultima: null, intervalo_medio_dias: null });
  });
});
