import { describe, expect, it } from "vitest";

import { avaliar, fraseDoAcerto, impactoEstimadoCents, taxaDeAcerto } from "./avaliacao";
import { montarFicha, textoDaCarta } from "./ficha";
import { fraseDoTeste, pontosDoTeste, resultadoDepois, somarTeste } from "./teste-historico";

const depois = (gasto: number, receita: number) => ({ gastoCents: gasto * 100, receitaCents: receita * 100 });

describe("o piloto se confere pelos 7 dias seguintes", () => {
  it("⭐ pausar acerta quando o anúncio seguiu fraco; erra quando voltou a vender", () => {
    expect(avaliar("pausar_anuncio", depois(200, 220))).toBe(true); // 1,1×
    expect(avaliar("pausar_anuncio", depois(200, 600))).toBe(false); // 3×
  });

  it("subir acerta com ≥ 2×; baixar acerta com < 1,5×", () => {
    expect(avaliar("subir_orcamento", depois(500, 1200))).toBe(true);
    expect(avaliar("subir_orcamento", depois(500, 700))).toBe(false);
    expect(avaliar("baixar_orcamento", depois(500, 600))).toBe(true);
  });

  it("⭐ sem gasto depois (anúncio pausado por alguém), não há veredito — nunca um falso acerto", () => {
    expect(avaliar("pausar_anuncio", depois(5, 0))).toBeNull();
    expect(avaliar("pausar_anuncio", null)).toBeNull();
    expect(avaliar("avisar_campanha_boa_parada", depois(500, 2000))).toBeNull();
  });

  it("impacto estimado: pausar troca o saldo por zero; subir traz 20% do saldo", () => {
    expect(impactoEstimadoCents("pausar_anuncio", depois(200, 120))).toBe(8000);
    expect(impactoEstimadoCents("subir_orcamento", depois(500, 1500))).toBe(20000);
    expect(impactoEstimadoCents("baixar_orcamento", depois(500, 300))).toBe(4000);
    expect(impactoEstimadoCents("trocar_criativo", depois(500, 300))).toBe(0);
  });

  it("taxa de acerto ignora os sem veredito", () => {
    const a = taxaDeAcerto([true, false, null, true]);
    expect(a).toEqual({ avaliadas: 3, acertos: 2 });
    expect(fraseDoAcerto(a)).toBe("Das 3 decisões já julgadas pelos 7 dias seguintes, 2 se confirmaram (67%).");
    expect(fraseDoAcerto({ avaliadas: 0, acertos: 0 })).toBeNull();
  });
});

describe("teste no histórico", () => {
  it("⭐ um ponto por semana, cada um com os 7 dias seguintes já fechados", () => {
    const p = pontosDoTeste("2026-12-14");
    expect(p[0]).toBe("2026-10-15");
    expect(p.at(-1)).toBe("2026-12-03"); // 03 + 6 = 09 ≤ 14; o próximo (10/12) terminaria em 16/12
    expect(p).toHaveLength(8);
  });

  it("resultado depois: do anúncio, ou a soma dos anúncios da campanha", () => {
    const meta = [
      { adId: "a", nome: null, campanhaId: "c", campanha: null, gastoCents: 10000, comprasNaPlataforma: 0, receitaNaPlataformaCents: 0 },
      { adId: "b", nome: null, campanhaId: "c", campanha: null, gastoCents: 5000, comprasNaPlataforma: 0, receitaNaPlataformaCents: 0 },
    ];
    const funil = new Map([["a", { anuncio: "a", receita_cents: 30000 } as never], ["b", { anuncio: "b", receita_cents: 1000 } as never]]);
    expect(resultadoDepois({ objetoTipo: "anuncio", objetoId: "b" }, meta, funil)).toEqual({ gastoCents: 5000, receitaCents: 1000 });
    expect(resultadoDepois({ objetoTipo: "campanha", objetoId: "c" }, meta, funil)).toEqual({ gastoCents: 15000, receitaCents: 31000 });
    expect(resultadoDepois({ objetoTipo: "anuncio", objetoId: "z" }, meta, funil)).toBeNull();
  });

  it("soma e frase", () => {
    const s = somarTeste([
      { acao: "pausar_anuncio", veredito: true, impactoCents: 8000 },
      { acao: "pausar_anuncio", veredito: false, impactoCents: -3000 },
      { acao: "trocar_criativo", veredito: null, impactoCents: 0 },
    ]);
    expect(s).toMatchObject({ decisoes: 3, avaliadas: 2, acertos: 1, impactoCents: 5000 });
    expect(fraseDoTeste({ ...s, de: "2026-10-15", ate: "2026-12-14", pontos: 8, rodadoEm: "" }).replace(/\u00a0/g, " ")).toBe(
      "Teste nos últimos 60 dias: 3 decisões — 1 de 2 se confirmaram (50%); saldo estimado R$ 50,00 a mais que a operação real.",
    );
  });
});

describe("a carta", () => {
  it("⭐ curta: totais, até 3 alertas, até 4 decisões e o aviso de que nada mudou", () => {
    const { ficha } = montarFicha({
      dia: "2026-12-15", fuso: "America/Sao_Paulo", recente: { from: "2026-12-01", to: "2026-12-14" },
      anuncios: [], campanhas: [], linhaDoTempo: [], falhas: ["a", "b", "c", "d"],
      decisoes: Array.from({ length: 6 }, (_, i) => ({ objetoTipo: "anuncio" as const, objetoId: String(i), objetoNome: `A${i}`, acao: "pausar_anuncio" as const, motivo: "", numeros: {} })),
    });
    const c = textoDaCarta(ficha);
    expect(c.startsWith("🧭 Piloto de tráfego — 15/12 (modo sombra)")).toBe(true);
    expect(c.match(/⚠️/g)).toHaveLength(3);
    expect(c).toContain("• Pausaria o anúncio A3");
    expect(c).not.toContain("A4\n");
    expect(c).toContain("• e mais 2");
    expect(c).toContain("Nada foi alterado na conta.");
  });
});
