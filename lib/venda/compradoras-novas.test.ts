import { describe, expect, it } from "vitest";

import { compradorasNovasPorDia } from "./painel-de-escala";

describe("compradoras novas por dia", () => {
  it("conta cada pessoa só no dia da primeira compra, e não conta quem já comprou antes da janela", () => {
    const vendas = [
      { contato: "ana", dia: "2026-12-02" },
      { contato: "ana", dia: "2026-12-01" },
      { contato: "bia", dia: "2026-12-01" },
      { contato: "cris", dia: "2026-12-02" },
      { contato: null, dia: "2026-12-02" },
    ];
    const r = compradorasNovasPorDia(vendas, new Set(["cris"]));
    expect(Object.fromEntries(r)).toEqual({ "2026-12-01": 2 });
  });
});
