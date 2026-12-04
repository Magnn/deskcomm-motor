import { describe, expect, it } from "vitest";

import { turnoJaTerminou, type PassoDoTurno } from "./fim-do-turno";

const envio = (ok: boolean): PassoDoTurno => ({
  toolCalls: [{ toolName: "send_message" }],
  toolResults: [{ toolName: "send_message", output: ok ? { ok: true, status: "aceita_aguardando_canal" } : { ok: false, error: { code: "x" } } }],
});
const nota: PassoDoTurno = { toolCalls: [{ toolName: "save_lead_note" }], toolResults: [{ toolName: "save_lead_note", output: { ok: true } }] };
const ferramentas = ["send_message", "save_lead_note", "update_lead_state"];

describe("o turno termina depois do envio e da anotação (04/12)", () => {
  it("envio aceito e depois só anotação: termina, sem a releitura final", () => {
    expect(turnoJaTerminou([envio(true), nota], ferramentas)).toBe(true);
  });

  it("anotação e envio no mesmo passo não encerram: o último passo tem o envio", () => {
    expect(turnoJaTerminou([{ toolCalls: [{ toolName: "send_message" }, { toolName: "save_lead_note" }], toolResults: envio(true).toolResults }], ferramentas)).toBe(false);
  });

  it("anotação antes do envio não encerra", () => {
    expect(turnoJaTerminou([nota], ferramentas)).toBe(false);
  });

  it("envio recusado não conta: o modelo ainda precisa responder", () => {
    expect(turnoJaTerminou([envio(false), nota], ferramentas)).toBe(false);
  });

  it("com o retorno agendável ainda não usado, deixa o modelo seguir", () => {
    expect(turnoJaTerminou([envio(true), nota], [...ferramentas, "schedule_followup"])).toBe(false);
    const agendou: PassoDoTurno = { toolCalls: [{ toolName: "schedule_followup" }] };
    expect(turnoJaTerminou([envio(true), agendou, nota], [...ferramentas, "schedule_followup"])).toBe(true);
  });

  it("passo sem ferramenta é o fim natural do SDK, não desta regra", () => {
    expect(turnoJaTerminou([envio(true), {}], ferramentas)).toBe(false);
  });
});
