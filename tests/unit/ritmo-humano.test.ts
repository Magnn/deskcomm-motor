import { describe, expect, it } from "vitest";
import { lerRitmo, pausaEntreBolhas, segundosTipicosEntreBolhas, sinalizaDigitandoEntreBolhas } from "@/lib/ritmo/tipos";
import { readFileSync } from "node:fs";

const x = (n: number) => "x".repeat(n);

describe("ritmo humano: faixa por tamanho do balão", () => {
  it("curto 5–10 s, médio 10–25 s, longo 35–55 s", () => {
    expect(pausaEntreBolhas("humano", x(40), () => 0)).toBe(5_000);
    expect(pausaEntreBolhas("humano", x(40), () => 1)).toBe(10_000);
    expect(pausaEntreBolhas("humano", x(150), () => 0)).toBe(10_000);
    expect(pausaEntreBolhas("humano", x(150), () => 1)).toBe(25_000);
    expect(pausaEntreBolhas("humano", x(400), () => 0)).toBe(35_000);
    expect(pausaEntreBolhas("humano", x(400), () => 1)).toBe(55_000);
  });

  it("acende o digitando, é lido do config e a tela mostra o meio da faixa", () => {
    expect(sinalizaDigitandoEntreBolhas("humano")).toBe(true);
    expect(lerRitmo({ ritmo: { modo: "humano" } })).toBe("humano");
    expect(segundosTipicosEntreBolhas("humano", 150)).toBe(18);
  });

  it("a espera vale também entre chamadas separadas de send_message no turno", () => {
    const turno = readFileSync("lib/agent-engine/agent/inbound-turn.ts", "utf8");
    expect(turno).toContain("const falta = jitter(corpo) - (Date.now() - ultimoEnvioDoTurnoEm);");
    expect(turno).toContain("ultimoEnvioDoTurnoEm = Date.now();");
  });
});
