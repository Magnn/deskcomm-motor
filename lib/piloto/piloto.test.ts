import { describe, expect, it } from "vitest";

import { sugestao, type AnuncioComparado, type Janela } from "@/lib/anuncio/comparacao-por-anuncio";

import { decidir, type CampanhaDoPiloto } from "./decisoes";
import { montarFicha } from "./ficha";
import { daAtividade, fraseDaLinha, mudancaDeVeiculacao } from "./linha-do-tempo";
import { modoDoPiloto } from "./modo";

const janela = (gasto: number, retorno: number, meta: number, compradores = 3): Janela => ({
  gastoCents: gasto * 100,
  leads: 50,
  compradores,
  receitaCents: Math.round(gasto * retorno * 100),
  retorno,
  retornoNaPlataforma: meta,
  comprasNaPlataforma: compradores,
});

function anuncio(adId: string, campanhaId: string, total: Janela, recente: Janela, veiculacao = "ACTIVE"): AnuncioComparado {
  return { adId, nome: `Anúncio ${adId}`, campanhaId, campanha: `Campanha ${campanhaId}`, veiculacao, total, recente, sugestao: sugestao(total, recente) };
}

// Os retornos medidos em 15/12/2026 na conta Nous (período todo / 14 dias / o que a Meta diz).
const A1 = anuncio("a1", "c1", janela(900, 3.73, 3.46), janela(605.74, 3.47, 3.19, 15));
const A6_5416 = anuncio("a6", "c1", janela(400, 1.11, 0.89), janela(231.18, 1.21, 1.08, 6));
const A4_VI = anuncio("a4", "c2", janela(700, 2.6, 2.48), janela(250.87, 1.48, 2.01, 4));
const A4_5617 = anuncio("a4b", "c2", janela(300, 1.36, 1.36), janela(195.64, 1.07, 1.07, 4));

const campanha = (id: string, ativa: boolean, orc: number | null, pausadaDesde: string | null = null): CampanhaDoPiloto => ({
  id, nome: `Campanha ${id}`, ativa, orcamentoDiarioCents: orc, pausadaDesde,
});

const AGORA = new Date("2026-12-15T12:00:00Z");

describe("decisões do piloto (modo sombra)", () => {
  it("⭐ pausa o fraco, troca o criativo do que caiu e nunca deixa a campanha sem anúncio", () => {
    const d = decidir({ anuncios: [A1, A6_5416, A4_VI, A4_5617], campanhas: [], agora: AGORA });
    const porAnuncio = Object.fromEntries(d.filter((x) => x.objetoTipo === "anuncio").map((x) => [x.objetoId, x.acao]));
    expect(porAnuncio).toEqual({ a6: "pausar_anuncio", a4: "trocar_criativo", a4b: "pausar_anuncio" });
  });

  it("não pausa o último anúncio ligado da campanha (trava 4)", () => {
    const d = decidir({ anuncios: [A6_5416], campanhas: [], agora: AGORA });
    expect(d).toEqual([]);
  });

  it("anúncio pausado nele mesmo não pede decisão; com a campanha parada, sim", () => {
    const pausado = anuncio("x", "c1", A6_5416.total, A6_5416.recente, "PAUSED");
    expect(decidir({ anuncios: [A1, pausado], campanhas: [], agora: AGORA })).toEqual([]);
    const campanhaParada = anuncio("y", "c1", A6_5416.total, A6_5416.recente, "CAMPAIGN_PAUSED");
    expect(decidir({ anuncios: [A1, campanhaParada], campanhas: [], agora: AGORA }).map((x) => x.acao)).toEqual(["pausar_anuncio"]);
  });

  it("⭐ sobe 20% a campanha que devolve ≥ 2× e baixa 20% a que devolve < 1,5×", () => {
    const d = decidir({ anuncios: [A1, A6_5416, A4_VI, A4_5617], campanhas: [campanha("c1", true, 7100), campanha("c2", true, 7300)], agora: AGORA });
    const c1 = d.find((x) => x.objetoId === "c1");
    const c2 = d.find((x) => x.objetoId === "c2");
    // c1: (605,74×3,47 + 231,18×1,21) ÷ 836,92 ≈ 2,85× → subir; c2: ≈ 1,3× → baixar.
    expect(c1?.acao).toBe("subir_orcamento");
    expect(c1?.numeros.orcamento_novo_cents).toBe(8520);
    expect(c2?.acao).toBe("baixar_orcamento");
    expect(c2?.numeros.orcamento_novo_cents).toBe(5840);
  });

  it("orçamento no conjunto (campanha sem orçamento próprio) não recebe decisão de orçamento", () => {
    const d = decidir({ anuncios: [A1], campanhas: [campanha("c1", true, null)], agora: AGORA });
    expect(d.filter((x) => x.objetoTipo === "campanha")).toEqual([]);
  });

  it("⭐ campanha boa parada há mais de 6 h vira aviso; parada há 1 h, ainda não", () => {
    const ha = (h: number) => new Date(AGORA.getTime() - h * 3_600_000).toISOString();
    const longa = decidir({ anuncios: [A1], campanhas: [campanha("c1", false, 7100, ha(11))], agora: AGORA });
    expect(longa.map((x) => x.acao)).toEqual(["avisar_campanha_boa_parada"]);
    expect(longa[0]?.motivo).toContain("há 11 h");
    expect(decidir({ anuncios: [A1], campanhas: [campanha("c1", false, 7100, ha(1))], agora: AGORA })).toEqual([]);
  });
});

describe("linha do tempo", () => {
  // Formato real devolvido pela plataforma em 15/12/2026.
  const pausa = {
    event_time: "2026-12-15T03:25:37+0000",
    event_type: "update_campaign_run_status",
    translated_event_type: "Status da campanha atualizado",
    object_id: "120252478314070639",
    object_name: "VENDAS | ZAP | PRINCIPAL | CBO | 22-11",
    actor_name: "Magno Henrique",
    application_name: "Power Editor",
    extra_data: '{"run_status":{"old_value":1,"new_value":15},"old_value":"Ativa","new_value":"Inativa","type":"run_status"}',
  };

  it("⭐ converte a atividade e reconhece a pausa de campanha", () => {
    const l = daAtividade("act_1", pausa);
    expect(l).toMatchObject({ evento: "update_campaign_run_status", antes: "Ativa", depois: "Inativa", autor: "Magno Henrique", aplicativo: "Power Editor" });
    expect(mudancaDeVeiculacao(l!)).toBe("pausou");
    expect(fraseDaLinha(l!, "America/Sao_Paulo")).toBe("15/12 00:25 — Magno Henrique (Power Editor) pausou a campanha VENDAS | ZAP | PRINCIPAL | CBO | 22-11");
  });

  it("a chave é estável (a leitura repete a janela sem duplicar) e extra_data quebrado não derruba", () => {
    expect(daAtividade("act_1", pausa)?.chave).toBe(daAtividade("act_1", { ...pausa })?.chave);
    expect(daAtividade("act_1", { ...pausa, extra_data: "{quebrado" })).toMatchObject({ antes: null, depois: null });
    expect(daAtividade("act_1", { event_type: "x" })).toBeNull();
  });
});

describe("ficha viva", () => {
  it("⭐ campanhas que gastaram todas paradas = alerta crítico, com quem pausou", () => {
    const l = daAtividade("act_1", {
      event_time: "2026-12-15T03:25:37+0000", event_type: "update_campaign_run_status", object_id: "c1", object_name: "Principal",
      actor_name: "Magno Henrique", application_name: "Power Editor", extra_data: '{"old_value":"Ativa","new_value":"Inativa"}',
    })!;
    const f = montarFicha({
      dia: "2026-12-15", fuso: "America/Sao_Paulo", recente: { from: "2026-12-01", to: "2026-12-14" },
      anuncios: [A1, A6_5416], campanhas: [campanha("c1", false, 7100, l.ocorridoEm)], decisoes: [], linhaDoTempo: [l], falhas: [],
    });
    expect(f.severidade).toBe("critical");
    expect(f.titulo).toBe("Piloto de tráfego — 15/12");
    expect(f.texto).toContain("Nenhuma das 1 campanhas");
    expect(f.texto).toContain("Magno Henrique (Power Editor) pausou a campanha Principal — segue parada.");
    expect(f.texto).toContain("modo sombra — nada foi alterado");
    // A pausa já está no alerta: não se repete em "o que mudou".
    expect(f.ficha.mudancas).toEqual([]);
  });

  it("conta saudável: info, sem alerta", () => {
    const f = montarFicha({
      dia: "2026-12-15", fuso: "America/Sao_Paulo", recente: { from: "2026-12-01", to: "2026-12-14" },
      anuncios: [A1], campanhas: [campanha("c1", true, 7100)], decisoes: [], linhaDoTempo: [], falhas: [],
    });
    expect(f.severidade).toBe("info");
    expect(f.ficha.alertas).toEqual([]);
  });
});

describe("modo", () => {
  it("só 'sombra' liga; qualquer outra coisa é desligado", () => {
    expect(modoDoPiloto({ piloto_trafego: { modo: "sombra" } })).toBe("sombra");
    expect(modoDoPiloto({ piloto_trafego: { modo: "piloto" } })).toBe("desligado");
    expect(modoDoPiloto(null)).toBe("desligado");
  });
});
