import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * ⭐ 29/11/2026: a conferência da recusa no meio do turno (#650) rodava ANTES da pausa de "digitar" o balão. O turno
 * conferiu, esperou ~20 s com o "digitando…" aceso, ela escreveu "Eu nao tenho dinheiro" nesse meio e, 8 s depois,
 * saiu a chave Pix. A pausa tem de vir antes da conferência, e `enviar` não pode esperar de novo.
 *
 * Sabotagem: mover o bloco da pausa para depois de `recusaChegouNoMeioDoTurno(` deixa o ⭐ vermelho.
 */
const fonte = fs.readFileSync(path.join(process.cwd(), "lib/agent-engine/agent/inbound-turn.ts"), "utf8");

describe("pausa do balão antes da conferência da recusa", () => {
  it("⭐ a pausa é paga antes de conferir se ela recusou", () => {
    const pausa = fonte.indexOf("pausaDestaChamadaPaga = true;");
    const conferencia = fonte.indexOf("await recusaChegouNoMeioDoTurno(");
    expect(pausa).toBeGreaterThan(0);
    expect(conferencia).toBeGreaterThan(pausa);
  });

  it("o envio não espera duas vezes a mesma pausa", () => {
    expect(fonte).toMatch(/if \(!pausaDestaChamadaPaga && ritmoDoAgente !== 'rapido'/);
  });
});
