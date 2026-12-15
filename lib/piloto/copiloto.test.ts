import { describe, expect, it } from "vitest";

import { aplicarTravas, copilotoLiberado, podeDesfazer } from "./copiloto";
import type { DecisaoDoPiloto } from "./decisoes";

const agora = new Date("2026-12-20T12:00:00Z");
const d = (acao: DecisaoDoPiloto["acao"], objetoId = "1", orc = 10000): DecisaoDoPiloto => ({
  objetoTipo: acao === "pausar_anuncio" ? "anuncio" : "campanha", objetoId, objetoNome: `C${objetoId}`, acao, motivo: "m",
  numeros: { orcamento_diario_cents: orc },
});
const base = { agora, ultimaMudanca: new Map<string, string>(), recusas: [], tetoDiarioCents: null, orcamentoLigadoCents: 0 };

describe("copilotoLiberado", () => {
  it("só com 10 julgadas e 70%", () => {
    expect(copilotoLiberado({ avaliadas: 9, acertos: 9 }).liberado).toBe(false);
    expect(copilotoLiberado({ avaliadas: 10, acertos: 6 }).liberado).toBe(false);
    expect(copilotoLiberado({ avaliadas: 10, acertos: 7 }).liberado).toBe(true);
    expect(copilotoLiberado({ avaliadas: 3, acertos: 2 }).frase).toContain("Hoje: 2 de 3");
  });
});

describe("aplicarTravas", () => {
  it("objeto mexido há menos de 72 h não recebe proposta de verba, mas pausa passa", () => {
    const ultimaMudanca = new Map([["1", "2026-12-19T12:00:00Z"]]);
    const r = aplicarTravas([d("subir_orcamento"), d("pausar_anuncio")], { ...base, ultimaMudanca });
    expect(r.decisoes.map((x) => x.acao)).toEqual(["pausar_anuncio"]);
    expect(r.seguradas[0]).toContain("mudou há 24 h");
    expect(aplicarTravas([d("subir_orcamento")], { ...base, ultimaMudanca: new Map([["1", "2026-12-16T12:00:00Z"]]) }).decisoes).toHaveLength(1);
  });

  it("lembra da recusa do dono por 7 dias, com o motivo", () => {
    const recusas = [{ objetoId: "1", acao: "subir_orcamento", recusadaEm: "2026-12-15T10:00:00Z", motivo: "fim de mês" }];
    const r = aplicarTravas([d("subir_orcamento"), d("baixar_orcamento")], { ...base, recusas });
    expect(r.decisoes.map((x) => x.acao)).toEqual(["baixar_orcamento"]);
    expect(r.seguradas[0]).toBe('Não proponho de novo para C1: você recusou em 15/12 ("fim de mês").');
    const velha = [{ ...recusas[0]!, recusadaEm: "2026-12-10T10:00:00Z" }];
    expect(aplicarTravas([d("subir_orcamento")], { ...base, recusas: velha }).decisoes).toHaveLength(1);
  });

  it("teto diário: as subidas somam e param no teto", () => {
    const r = aplicarTravas([d("subir_orcamento", "1", 10000), d("subir_orcamento", "2", 10000)], { ...base, tetoDiarioCents: 22500, orcamentoLigadoCents: 20000 });
    expect(r.decisoes.map((x) => x.objetoId)).toEqual(["1"]);
    expect(r.seguradas[0]).toContain("teto diário");
  });
});

describe("podeDesfazer", () => {
  it("subir e pausar em até 24 h, uma vez", () => {
    expect(podeDesfazer("subir_orcamento", "2026-12-20T00:00:00Z", null, agora)).toBe(true);
    expect(podeDesfazer("pausar_anuncio", "2026-12-19T11:00:00Z", null, agora)).toBe(false);
    expect(podeDesfazer("baixar_orcamento", "2026-12-20T00:00:00Z", null, agora)).toBe(false);
    expect(podeDesfazer("subir_orcamento", "2026-12-20T00:00:00Z", "2026-12-20T01:00:00Z", agora)).toBe(false);
    expect(podeDesfazer("subir_orcamento", null, null, agora)).toBe(false);
  });
});
