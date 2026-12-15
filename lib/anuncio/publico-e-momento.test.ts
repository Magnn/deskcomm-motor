import { describe, expect, it } from "vitest";

import { montarPublicoEMomento, type PublicoEMomentoDoBanco } from "./publico-e-momento";

// Números medidos em produção em 14/12/2026 (30 dias), arredondados.
const banco: PublicoEMomentoDoBanco = {
  por_hora: [
    { hora: 0, leads: 76, pagaram: 5, receita_cents: 54000 },
    { hora: 3, leads: 21, pagaram: 1, receita_cents: 13000 },
    { hora: 8, leads: 82, pagaram: 1, receita_cents: 12100 },
    { hora: 10, leads: 74, pagaram: 8, receita_cents: 105100 },
    { hora: 15, leads: 160, pagaram: 5, receita_cents: 42000 },
    { hora: 18, leads: 148, pagaram: 13, receita_cents: 173400 },
    { hora: 21, leads: 214, pagaram: 11, receita_cents: 103400 },
    { hora: 22, leads: 145, pagaram: 8, receita_cents: 98000 },
  ],
  por_dia_da_semana: [1, 2, 3, 4, 5, 6, 7].map((dia) => ({ dia, dias: 4, leads: 300, pagaram: 15, receita_cents: dia === 4 ? 256888 : 180000 })),
  por_dia_do_mes: [
    { dia: 1, dias: 1, leads: 117, pagaram: 6, receita_cents: 79700 },
    { dia: 3, dias: 1, leads: 143, pagaram: 9, receita_cents: 143100 },
    { dia: 12, dias: 1, leads: 93, pagaram: 2, receita_cents: 34400 },
    { dia: 13, dias: 1, leads: 106, pagaram: 1, receita_cents: 11700 },
    { dia: 18, dias: 1, leads: 40, pagaram: 0, receita_cents: 0 },
    { dia: 30, dias: 1, leads: 113, pagaram: 6, receita_cents: 70400 },
  ],
  idade_de_quem_compra: [
    { faixa: "18-24", compradoras: 1, receita_cents: 13000 },
    { faixa: "25-34", compradoras: 6, receita_cents: 46900 },
    { faixa: "35-44", compradoras: 4, receita_cents: 33500 },
    { faixa: "45-54", compradoras: 26, receita_cents: 360600 },
    { faixa: "55-64", compradoras: 14, receita_cents: 175600 },
    { faixa: "65+", compradoras: 13, receita_cents: 151488 },
  ],
  compradoras: 178,
  compradoras_com_idade: 64,
};

const idadeNaPlataforma = [
  { chave: "25-34", gastoCents: 40000, conversas: 300, compras: 5 },
  { chave: "35-44", gastoCents: 60000, conversas: 400, compras: 10 },
  { chave: "45-54", gastoCents: 50000, conversas: 300, compras: 15 },
  { chave: "55-64", gastoCents: 30000, conversas: 150, compras: 13 },
  { chave: "65+", gastoCents: 20000, conversas: 90, compras: 10 },
];

const horaNaPlataforma = Array.from({ length: 24 }, (_, h) => ({ chave: String(h), gastoCents: 10000, conversas: 50, compras: 1 }));

describe("montarPublicoEMomento", () => {
  const r = montarPublicoEMomento({ banco, idadeNaPlataforma, horaNaPlataforma });

  it("põe a receita de quem comprou ao lado do gasto da plataforma, por idade", () => {
    const f45 = r.idade.find((l) => l.faixa === "45-54")!;
    expect(f45.parteDoGastoPct).toBe(25);
    expect(f45.compradoras).toBe(26);
    expect(f45.ticketCents).toBe(13869);
    expect(r.idade.find((l) => l.faixa === "18-24")!.gastoCents).toBe(0);
    expect(r.achados).toContainEqual({ tipo: "idade_fora_do_gasto", faixas: "45+", parteDaReceitaPct: 88, parteDoGastoPct: 50 });
  });

  it("avisa quando a idade é conhecida de menos da metade de quem comprou", () => {
    expect(r.achados).toContainEqual({ tipo: "idade_desconhecida", cobertura: 36 });
  });

  it("não tira taxa de bloco sem amostra", () => {
    const madrugada = r.porHora.find((b) => b.rotulo === "0-5")!;
    expect(madrugada.leads).toBe(97);
    expect(madrugada.retorno).toBe(1.12);
    const virada = r.porDiaDoMes.find((b) => b.rotulo === "16-20")!;
    expect(virada.leads).toBe(40);
    expect(r.porDiaDoMes.find((b) => b.rotulo === "21-25")!.receitaPorLeadCents).toBeNull();
  });

  it("acha a melhor hora, a virada do mês e o melhor dia da semana", () => {
    expect(r.achados.find((a) => a.tipo === "melhor_hora")).toMatchObject({ rotulo: "10-13" });
    expect(r.achados.find((a) => a.tipo === "virada_do_mes")).toMatchObject({ vezes: 4.1 });
    expect(r.achados.find((a) => a.tipo === "melhor_dia_da_semana")).toMatchObject({ dia: "qui" });
  });

  it("sem dados, sai vazio e sem achado", () => {
    const vazio = montarPublicoEMomento({
      banco: { por_hora: [], por_dia_da_semana: [], por_dia_do_mes: [], idade_de_quem_compra: [], compradoras: 0, compradoras_com_idade: 0 },
      idadeNaPlataforma: [],
      horaNaPlataforma: [],
    });
    expect(vazio.achados).toEqual([]);
    expect(vazio.idade.every((l) => l.parteDoGastoPct === 0)).toBe(true);
  });
});
