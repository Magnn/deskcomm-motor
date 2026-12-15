import { describe, expect, it } from "vitest";

import type { DecisaoDoPiloto } from "./decisoes";
import { montarFicha, textoDaCarta } from "./ficha";
import { aplicarMomento, capacidadeAguenta, forcaDosDias, momentoDoDia } from "./momento";

/** 91 dias (15/09–14/12/2026): R$ 100 por dia, R$ 300 nos dias 5 e 20 do mês, R$ 0 aos domingos. */
function livro(): Map<string, number> {
  const m = new Map<string, number>();
  for (let t = Date.parse("2026-09-15T00:00:00Z"); t <= Date.parse("2026-12-14T00:00:00Z"); t += 86_400_000) {
    const d = new Date(t);
    m.set(d.toISOString().slice(0, 10), d.getUTCDay() === 0 ? 0 : d.getUTCDate() === 5 || d.getUTCDate() === 20 ? 30000 : 10000);
  }
  return m;
}
const decisao = (acao: DecisaoDoPiloto["acao"]): DecisaoDoPiloto => ({ objetoTipo: "campanha", objetoId: "1", objetoNome: "C1", acao, motivo: "m.", numeros: {} });

describe("forcaDosDias / momentoDoDia", () => {
  const f = forcaDosDias(livro(), "2026-09-15", "2026-12-14")!;

  it("acha o domingo fraco e o dia do pagamento forte, só pelo livro", () => {
    expect(f.semana[0]).toBe(0);
    expect(f.mes[4]!).toBeGreaterThan(2);
    expect(momentoDoDia(f, "2027-01-05").tipo).toBe("forte"); // terça, dia 5
    expect(momentoDoDia(f, "2026-12-20").tipo).toBe("fraco"); // domingo vence o dia 20
    expect(momentoDoDia(f, "2026-12-16").tipo).toBe("comum");
  });

  it("a frase diz o porquê", () => {
    expect(momentoDoDia(f, "2027-01-05").frase).toMatch(/^Hoje \(terça, dia 5\) costuma faturar \+\d+% contra a média/);
  });

  it("pouco histórico ou nenhuma venda: sem calendário", () => {
    expect(forcaDosDias(livro(), "2026-11-01", "2026-12-14")).toBeNull();
    expect(forcaDosDias(new Map(), "2026-09-15", "2026-12-14")).toBeNull();
  });
});

describe("capacidadeAguenta", () => {
  const cap = (orcamento: number | null, numeros = 2) => ({ numeros, leadsHoje: 0, leadsComTeto: 0, orcamento, cheios: 0 });
  it("compara o ritmo com +20% contra o teto dos números", () => {
    expect(capacidadeAguenta(cap(120), 100)?.aguenta).toBe(true);
    expect(capacidadeAguenta(cap(110), 100)?.aguenta).toBe(false);
    expect(capacidadeAguenta(cap(null), 100)).toBeNull();
    expect(capacidadeAguenta(cap(100, 0), 10)?.aguenta).toBe(false);
    expect(capacidadeAguenta(null, 10)).toBeNull();
  });
});

describe("aplicarMomento", () => {
  const forte = { tipo: "forte" as const, indice: 1.5, frase: "" };
  const fraco = { tipo: "fraco" as const, indice: 0.5, frase: "" };

  it("segura subir em dia fraco e com números cheios; segura baixar em dia forte", () => {
    expect(aplicarMomento([decisao("subir_orcamento")], { momento: fraco, capacidade: null }).decisoes).toEqual([]);
    expect(aplicarMomento([decisao("subir_orcamento")], { momento: null, capacidade: { aguenta: false, frase: "cheio" } }).seguradas[0]).toContain("não aguenta");
    expect(aplicarMomento([decisao("baixar_orcamento")], { momento: forte, capacidade: null }).decisoes).toEqual([]);
  });

  it("não segura pausa nem troca de criativo, e reforça o motivo de subir no dia forte", () => {
    const r = aplicarMomento([decisao("pausar_anuncio"), decisao("trocar_criativo"), decisao("subir_orcamento")], { momento: forte, capacidade: { aguenta: true, frase: "" } });
    expect(r.decisoes.map((d) => d.acao)).toEqual(["pausar_anuncio", "trocar_criativo", "subir_orcamento"]);
    expect(r.decisoes[2]!.motivo).toContain("hoje costuma ser forte (+50%)");
  });
});

describe("a ficha mostra o dia e o que segurou", () => {
  it("texto e carta", () => {
    const m = montarFicha({
      dia: "2026-12-15", fuso: "America/Sao_Paulo", recente: { from: "2026-12-01", to: "2026-12-14" }, anuncios: [], campanhas: [],
      decisoes: [], linhaDoTempo: [], falhas: [], momento: "Hoje (terça, dia 15) costuma faturar −10%", capacidade: "Os 2 números aguentam 100", seguradas: ["Não subo o orçamento de C1"],
    });
    expect(m.texto).toContain("O dia e o atendimento:");
    expect(m.texto).toContain("• Não subo o orçamento de C1");
    expect(textoDaCarta(m.ficha)).toContain("✋ Não subo o orçamento de C1");
  });
});
