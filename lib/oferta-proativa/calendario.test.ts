import { describe, expect, it } from "vitest";

import { diaNoFuso, ofertaDoDia, tipoDoDia } from "./calendario";
import { ofertaProativaSchema } from "./config";

const TZ = "America/Sao_Paulo";
const cfg = ofertaProativaSchema.parse({
  enabled: true,
  ofertas: [{ id: "pergunta", motivo: "ofereça a pergunta nova com o desejo antes do valor", dias_entre_repeticoes: 5 }],
  calendario: { dias_fortes_do_mes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 21, 22, 23, 29, 30, 31], dias_de_segurar_da_semana: [0] },
});

describe("diaNoFuso", () => {
  it("usa o fuso da organização, não o UTC", () => {
    // 01:00 UTC de segunda, 14/12 = 22:00 de domingo, 13/12, em São Paulo.
    expect(diaNoFuso(new Date("2026-12-14T01:00:00Z"), TZ)).toEqual({ doMes: 13, daSemana: 0 });
  });
  it("fuso inválido cai no UTC", () => {
    expect(diaNoFuso(new Date("2026-12-14T01:00:00Z"), "Nao/Existe")).toEqual({ doMes: 14, daSemana: 1 });
  });
});

describe("tipoDoDia e ofertaDoDia", () => {
  it("domingo é de segurar, mesmo sendo dia forte do mês", () => {
    // 06/12/2026 é domingo.
    expect(tipoDoDia(cfg.calendario, new Date("2026-12-06T15:00:00Z"), TZ)).toBe("segurar");
    expect(ofertaDoDia(cfg, new Date("2026-12-06T15:00:00Z"), TZ)).toBeNull();
  });
  it("dia forte divide o intervalo de repetição", () => {
    const hoje = ofertaDoDia(cfg, new Date("2026-12-08T15:00:00Z"), TZ);
    expect(tipoDoDia(cfg.calendario, new Date("2026-12-08T15:00:00Z"), TZ)).toBe("forte");
    expect(hoje?.ofertas[0]?.dias_entre_repeticoes).toBe(2);
  });
  it("dia comum fica como está", () => {
    const hoje = ofertaDoDia(cfg, new Date("2026-12-16T15:00:00Z"), TZ);
    expect(hoje?.ofertas[0]?.dias_entre_repeticoes).toBe(5);
  });
  it("sem calendário, todo dia é comum", () => {
    const sem = ofertaProativaSchema.parse({ enabled: true, ofertas: cfg.ofertas });
    expect(ofertaDoDia(sem, new Date("2026-12-06T15:00:00Z"), TZ)).toBe(sem);
  });
});
