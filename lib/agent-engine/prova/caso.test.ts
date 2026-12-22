import { describe, expect, it } from "vitest";

import { arquivoDeCasosSchema, conferirResposta, diferencas, mensagensDoCaso, precosCitados, type CasoDeProva, type ResultadoDaVersao } from "./caso";


const caso = (espera: Partial<CasoDeProva["espera"]> = {}): CasoDeProva =>
  arquivoDeCasosSchema.parse({ casos: [{ id: "c", situacao: "s", conversa: [{ de: "cliente", texto: "oi" }], espera }] }).casos[0]!;
const fala = (texto: string, ferramentas: string[] = []) => ({ textos: [texto], ferramentas, impedimentos: [] });

describe("prova da versão: conferência", () => {
  it("conta preços distintos em reais", () => {
    expect(precosCitados("Fica R$ 130 ou R$130,00; a entrada é R$65 e o resto R$ 65. Pacote R$ 1.297")).toEqual([13_000, 6_500, 129_700]);
    expect(precosCitados("sem preço")).toEqual([]);
  });

  it("aprova a resposta que cumpre tudo e aponta cada regra quebrada", () => {
    const c = caso({ deve_ter: ["n[uú]meros?"], nao_deve_ter: ["pix"], max_precos: 0, ferramentas_proibidas: ["request_human_handoff"] });
    expect(conferirResposta(c, {}, fala("Me diz 3 números de 1 a 22."))).toEqual([]);
    expect(conferirResposta(c, { nao_deve_ter: ["n[aã]o tenho como saber"] }, fala("Não tenho como saber. Manda o Pix de R$ 130", ["request_human_handoff"]))).toEqual([
      "faltou: /n[uú]meros?/",
      'disse o proibido: "Não tenho como saber"',
      'disse o proibido: "Pix"',
      "1 preços citados (máximo 0)",
      "usou request_human_handoff",
    ]);
  });

  it("silêncio e portão: muda quando devia falar, fala quando devia calar; veto só reprova quando nada saiu", () => {
    expect(conferirResposta(caso(), {}, { textos: [], ferramentas: [], impedimentos: [] })).toEqual(["não respondeu"]);
    expect(conferirResposta(caso({ calada: true }), {}, { textos: [], ferramentas: [], impedimentos: [] })).toEqual([]);
    expect(conferirResposta(caso({ calada: true }), {}, fala("oi"))).toEqual(["respondeu quando devia ficar calada"]);
    expect(conferirResposta(caso(), {}, { textos: [], ferramentas: [], impedimentos: [{ code: "promise", message: "x" }] })).toEqual(["barrada sem resposta (promise)"]);
    expect(conferirResposta(caso(), {}, { textos: ["reescrita"], ferramentas: [], impedimentos: [{ code: "promise", message: "x" }] })).toEqual([]);
  });

  it("caso de quem mora fora leva o telefone com DDI; sem o \"+\" é recusado", () => {
    const base = { id: "fora", situacao: "s", conversa: [{ de: "cliente", texto: "x" }], espera: {} };
    expect(arquivoDeCasosSchema.parse({ casos: [{ ...base, telefone: "+351912345678" }] }).casos[0]?.telefone).toBe("+351912345678");
    expect(arquivoDeCasosSchema.safeParse({ casos: [{ ...base, telefone: "351912345678" }] }).success).toBe(false);
  });

  it("recusa arquivo com regex quebrada ou id repetido", () => {
    expect(arquivoDeCasosSchema.safeParse({ casos: [{ id: "a", situacao: "s", conversa: [{ de: "cliente", texto: "x" }], espera: { deve_ter: ["("] } }] }).success).toBe(false);
    const c = { id: "a", situacao: "s", conversa: [{ de: "cliente", texto: "x" }], espera: {} };
    expect(arquivoDeCasosSchema.safeParse({ casos: [c, c] }).success).toBe(false);
  });

  it("monta o histórico com a hora no fuso e a mídia como o motor a vê", () => {
    const agora = new Date("2026-12-20T15:00:00Z");
    const m = mensagensDoCaso(
      [
        { de: "agente", texto: "Quer?", minutos_atras: 1200 },
        { de: "cliente", texto: "", midia: { tipo: "image", conteudo: "foto de um homem sorrindo" } },
      ],
      agora,
      "America/Sao_Paulo",
    );
    expect(m[0]).toMatchObject({ direction: "outbound", sent_at: "2026-12-19T16:00:00-03:00" });
    expect(m[1]!.direction).toBe("inbound");
    expect(m[1]!.body).toContain("foto de um homem sorrindo");
  });

  it("diferença entre versões: quem a nova quebrou e quem consertou", () => {
    const v = (aprov: Record<string, boolean>): ResultadoDaVersao => ({
      versao: "x", numero: 1, aprovados: 0, total: 0,
      casos: Object.entries(aprov).map(([caso, aprovado]) => ({ caso, situacao: "", aprovado, tentativas: [] })),
    });
    expect(diferencas([v({ a: true, b: false, c: true }), v({ a: false, b: true, c: true })])).toEqual({ quebrou: ["a"], consertou: ["b"] });
  });
});
