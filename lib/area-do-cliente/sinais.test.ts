import { describe, expect, it } from "vitest";

import { SENTIMENTO, SENTIMENTOS, SINAL, TIPOS_DE_SINAL, blocoDosSinais, ehSentimento, ehTipoDeSinal, termometroDosSinais, type SinalRegistrado } from "./sinais";

const agora = new Date("2026-12-18T15:00:00Z");
const ha = (dias: number) => new Date(agora.getTime() - dias * 86_400_000).toISOString();
const s = (tipo: SinalRegistrado["tipo"], dias: number): SinalRegistrado => ({ tipo, em: ha(dias) });

describe("termômetro dos sinais", () => {
  it("sem sinal: 50, morno, estável — nunca inventa leitura", () => {
    expect(termometroDosSinais([], agora)).toEqual({ valor: 50, faixa: "morno", tendencia: "estavel", sinais: 0 });
  });

  it("⭐ ele ligou e mandou mensagem hoje: aquece e sobe", () => {
    const t = termometroDosSinais([s("ligou", 0), s("mandou_mensagem", 0)], agora);
    expect(t.valor).toBeGreaterThanOrEqual(75);
    expect(t.faixa).toBe("quente");
    expect(t.tendencia).toBe("subindo");
  });

  it("⭐ visualizou sem responder e sumiu depois de semanas boas: esfria e cai", () => {
    const t = termometroDosSinais([s("sumiu", 0), s("visualizou_sem_responder", 1), s("mandou_mensagem", 9), s("ligou", 10)], agora);
    expect(t.tendencia).toBe("caindo");
    expect(t.valor).toBeLessThan(50);
  });

  it("o mesmo sinal pesa menos com o tempo e some depois da janela", () => {
    const hoje = termometroDosSinais([s("ligou", 0)], agora).valor;
    const semanaPassada = termometroDosSinais([s("ligou", 7)], agora).valor;
    expect(hoje).toBeGreaterThan(semanaPassada);
    expect(termometroDosSinais([s("ligou", 20)], agora)).toMatchObject({ valor: 50, sinais: 0 });
  });

  it("fica entre 0 e 100 mesmo com muitos sinais", () => {
    expect(termometroDosSinais(Array.from({ length: 30 }, () => s("bloqueou", 0)), agora).valor).toBe(0);
    expect(termometroDosSinais(Array.from({ length: 30 }, () => s("ligou", 0)), agora).valor).toBe(100);
  });

  it("todo tipo tem rótulo, emoji e peso; tipo estranho é recusado", () => {
    for (const t of TIPOS_DE_SINAL) expect(SINAL[t].rotulo.length).toBeGreaterThan(2);
    expect(ehTipoDeSinal("ligou")).toBe(true);
    expect(ehTipoDeSinal("hackeou")).toBe(false);
  });
});

describe("o bloco que o agente lê", () => {
  it("lista os sinais com o quando e o termômetro, e proíbe previsão", () => {
    const b = blocoDosSinais([s("ligou", 1), s("mandou_mensagem", 0)], agora);
    expect(b).toContain("Ligou (ontem)");
    expect(b).toContain("Mandou mensagem (hoje)");
    expect(b).toMatch(/Termômetro dos sinais: \d+\/100/);
    expect(b).toMatch(/não trate o termômetro como previsão/);
  });

  it("sem sinal na janela, nada entra no turno", () => {
    expect(blocoDosSinais([], agora)).toBe("");
    expect(blocoDosSinais([s("ligou", 30)], agora)).toBe("");
  });
});

describe("o que ela sentiu (0992)", () => {
  it("o sentimento não mexe no termômetro", () => {
    const sem = termometroDosSinais([s("sumiu", 0)], agora);
    const com = termometroDosSinais([{ ...s("sumiu", 0), sentimento: "com_tristeza" }], agora);
    expect(com).toEqual(sem);
  });

  it("⭐ o agente lê como ela ficou e acolhe isso antes de falar dele", () => {
    const b = blocoDosSinais([{ ...s("sumiu", 0), sentimento: "com_ansiedade" }], agora);
    expect(b).toContain("Sumiu (hoje; ela ficou: com ansiedade)");
    expect(b).toContain("acolha ISSO primeiro");
    expect(blocoDosSinais([s("sumiu", 0)], agora)).not.toContain("acolha ISSO primeiro");
  });

  it("a devolução de cada sentimento fala dela, nunca prevê o que ele sente", () => {
    for (const k of SENTIMENTOS) {
      const d = SENTIMENTO[k].devolucao.toLowerCase();
      expect(d).not.toMatch(/\bele (vai|sente|está|pensa|volta)/);
      expect(ehSentimento(k)).toBe(true);
    }
    expect(ehSentimento("feliz")).toBe(false);
  });
});
