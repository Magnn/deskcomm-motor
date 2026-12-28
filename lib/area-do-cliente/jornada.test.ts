import { describe, expect, it } from "vitest";

import { contarEstados, coortes, estadoNoApp, segundaDaSemana, type FatosDaCliente } from "./jornada";

const HOJE = "2026-12-20"; // domingo
const base: FatosDaCliente = {
  contact_id: "c1",
  nome: "Ana",
  convite_em: "2026-12-10T12:00:00Z",
  primeira_entrada: "2026-12-15",
  dias_ativos: ["2026-12-15", "2026-12-19", "2026-12-20"],
  dias_com_carta: ["2026-12-15"],
  dias_com_diario: [],
  aviso_ligado: true,
  dias_com_compra: [],
  comprou_alguma_vez: true,
};
const f = (o: Partial<FatosDaCliente>): FatosDaCliente => ({ ...base, ...o });

describe("estadoNoApp", () => {
  it("compra nos últimos 7 dias vence tudo", () => {
    expect(estadoNoApp(f({ dias_com_compra: ["2026-12-14"], primeira_entrada: null }), HOJE)).toBe("compradora_recente");
    expect(estadoNoApp(f({ dias_com_compra: ["2026-12-13"] }), HOJE)).not.toBe("compradora_recente");
  });

  it("sem entrada é convidada; parada e esfriando contam do último dia ativo", () => {
    expect(estadoNoApp(f({ primeira_entrada: null, dias_ativos: [] }), HOJE)).toBe("convidada_nao_entrou");
    expect(estadoNoApp(f({ dias_ativos: ["2026-12-13"] }), HOJE)).toBe("parada");
    expect(estadoNoApp(f({ dias_ativos: ["2026-12-17"] }), HOJE)).toBe("esfriando");
    // Sem nenhum dia ativo na janela, vale o dia da primeira entrada.
    expect(estadoNoApp(f({ dias_ativos: [], primeira_entrada: "2026-12-01" }), HOJE)).toBe("parada");
  });

  it("entrou sem revelar, engajada sem compra e sem aviso, nesta ordem", () => {
    expect(estadoNoApp(f({ dias_com_carta: [] }), HOJE)).toBe("entrou_nao_revelou");
    const tresCartas = ["2026-12-15", "2026-12-16", "2026-12-17"];
    expect(estadoNoApp(f({ dias_com_carta: tresCartas, comprou_alguma_vez: false, aviso_ligado: false }), HOJE)).toBe(
      "engajada_sem_compra",
    );
    expect(estadoNoApp(f({ aviso_ligado: false }), HOJE)).toBe("revelou_sem_aviso");
  });

  it("com aviso: sequência em risco, ritual pela metade ou em dia", () => {
    expect(estadoNoApp(f({ dias_com_carta: ["2026-12-19"] }), HOJE)).toBe("sequencia_em_risco");
    expect(estadoNoApp(f({ dias_com_carta: ["2026-12-20"] }), HOJE)).toBe("ritual_pela_metade");
    expect(estadoNoApp(f({ dias_com_carta: ["2026-12-20"], dias_com_diario: ["2026-12-20"] }), HOJE)).toBe("em_dia");
    expect(estadoNoApp(f({ dias_com_carta: ["2026-12-15"] }), HOJE)).toBe("em_dia");
  });
});

describe("contarEstados", () => {
  it("cada pessoa cai em um estado só, e os exemplos vêm das que estão há mais tempo", () => {
    const r = contarEstados(
      [
        f({ contact_id: "a", dias_ativos: ["2026-12-10"] }),
        f({ contact_id: "b", dias_ativos: ["2026-12-01"] }),
        f({ contact_id: "c", primeira_entrada: null, dias_ativos: [] }),
      ],
      HOJE,
    );
    expect(r.reduce((s, e) => s + e.pessoas, 0)).toBe(3);
    expect(r.find((e) => e.estado === "parada")!.exemplos.map((x) => x.contact_id)).toEqual(["b", "a"]);
  });
});

describe("coortes", () => {
  it("segunda-feira da semana", () => {
    expect(segundaDaSemana("2026-12-20")).toBe("2026-12-14");
    expect(segundaDaSemana("2026-12-14")).toBe("2026-12-14");
  });

  it("a base de cada passo só conta quem já teve o prazo inteiro", () => {
    const [estaSemana] = coortes(
      [
        f({ contact_id: "a", primeira_entrada: "2026-12-14", dias_com_carta: ["2026-12-14"], dias_ativos: ["2026-12-14", "2026-12-15"] }),
        f({ contact_id: "b", primeira_entrada: "2026-12-19", dias_com_carta: [], dias_ativos: ["2026-12-19", "2026-12-20"] }),
        f({ contact_id: "c", primeira_entrada: "2026-12-20", dias_com_carta: ["2026-12-20"], dias_ativos: ["2026-12-20"] }),
      ],
      HOJE,
    );
    expect(estaSemana!.semana).toBe("2026-12-14");
    expect(estaSemana!.entraram).toBe(3);
    // c entrou hoje: ainda não tem o 1º dia inteiro nem o dia seguinte.
    expect(estaSemana!.revelou_no_1o_dia).toEqual({ sim: 1, base: 2 });
    // b entrou ontem e voltou hoje, mas o "dia seguinte" só fecha amanhã.
    expect(estaSemana!.voltou_no_dia_seguinte).toEqual({ sim: 1, base: 1 });
    expect(estaSemana!.voltou_em_7_dias).toEqual({ sim: 0, base: 0 });
  });

  it("a compra do dia da entrada não conta: o link sai quando ela paga", () => {
    const [, , , velha] = coortes(
      [
        f({ contact_id: "a", primeira_entrada: "2026-11-23", dias_com_compra: ["2026-11-23"] }),
        f({ contact_id: "b", primeira_entrada: "2026-11-24", dias_com_compra: ["2026-11-24", "2026-12-01"] }),
      ],
      HOJE,
      4,
    );
    expect(velha!.semana).toBe("2026-11-23");
    expect(velha!.comprou_depois_em_14_dias).toEqual({ sim: 1, base: 2 });
  });

  it("semana sem entrada aparece zerada — é o sinal de que o link parou de chegar", () => {
    const r = coortes([f({ primeira_entrada: "2026-12-01" })], HOJE, 3);
    expect(r.map((c) => [c.semana, c.entraram])).toEqual([
      ["2026-12-14", 0],
      ["2026-12-07", 0],
      ["2026-11-30", 1],
    ]);
  });
});
