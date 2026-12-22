import { describe, expect, it } from "vitest";

import type { LinhaDoRelatorioCrua } from "@/lib/plataformas-de-anuncio/meta/insights";

import { derivadas, impostoCents, metricasDaLinha, resultadoPrincipal, somar } from "./metricas";
import { montarRelatorio, publico, type EntradaDoRelatorio } from "./montar";
import { agruparEmPecas, distancia, urlDaPlataforma } from "./pecas";
import { montarPlanilha, paraCsv } from "./planilhas";

const conversa = (n: number) => ({ action_type: "onsite_conversion.messaging_conversation_started_7d", value: String(n) });

function anuncio(id: string, nome: string, gasto: string, conversas: number, extra: Partial<LinhaDoRelatorioCrua> = {}): LinhaDoRelatorioCrua {
  return {
    ad_id: id, ad_name: nome, adset_name: "Conjunto", campaign_name: "Campanha",
    spend: gasto, impressions: "1000", reach: "800", inline_link_clicks: "20", actions: [conversa(conversas)], ...extra,
  };
}

function entrada(parcial: Partial<EntradaDoRelatorio> = {}): EntradaDoRelatorio {
  return {
    conta: { id: "act_1", nome: "Conta", moeda: "BRL", fuso: "America/Sao_Paulo" },
    periodo: { de: "2026-12-01", ate: "2026-12-10" },
    impostoPct: null,
    total: null,
    campanhas: [{ campaign_id: "c1", campaign_name: "Campanha", spend: "300", impressions: "3000", actions: [conversa(30)] }],
    conjuntos: [],
    anuncios: [],
    dias: [],
    horas: [],
    idadeGenero: [],
    plataformas: [],
    criativos: new Map(),
    pecaDoAnuncio: new Map(),
    funil: null,
    ...parcial,
  };
}

describe("métricas", () => {
  it("compra contada com dois nomes entra pelo maior, nunca pela soma", () => {
    const m = metricasDaLinha({
      spend: "10.5",
      actions: [
        { action_type: "omni_purchase", value: "3" },
        { action_type: "onsite_conversion.purchase", value: "3" },
      ],
    });
    expect(m.compras).toBe(3);
    expect(m.gastoCents).toBe(1050);
  });

  it("a compra do número e a cópia dela no pixel são a mesma venda: omni_purchase (a soma) não conta", () => {
    // Medido em 22/12/2026 no ZAP 5617: a Meta devolveu omni 32 = 16 do conjunto do número + 16 do pixel.
    const m = metricasDaLinha({
      spend: "451.84",
      actions: [
        { action_type: "omni_purchase", value: "32" },
        { action_type: "onsite_conversion.purchase", value: "16" },
        { action_type: "offsite_conversion.fb_pixel_purchase", value: "16" },
        { action_type: "purchase", value: "16" },
      ],
      action_values: [
        { action_type: "omni_purchase", value: "2636" },
        { action_type: "onsite_conversion.purchase", value: "1313" },
        { action_type: "offsite_conversion.fb_pixel_purchase", value: "1323" },
      ],
    });
    expect(m.compras).toBe(16);
    expect(m.valorDeComprasCents).toBe(132300);
  });

  it("alcance não soma entre linhas, e ausente não vira zero", () => {
    expect(metricasDaLinha({ spend: "1" }).alcance).toBeNull();
    const soma = somar([metricasDaLinha({ reach: "100" }), metricasDaLinha({ reach: "100" })]);
    expect(soma.alcance).toBeNull();
    expect(somar([metricasDaLinha({ reach: "100" })]).alcance).toBe(100);
  });

  it("sem resultado não há custo por resultado", () => {
    const m = metricasDaLinha({ spend: "50", impressions: "1000" });
    expect(resultadoPrincipal(m)).toBe("cliquesNoLink");
    expect(derivadas(m, "cliquesNoLink").custoPorResultadoCents).toBeNull();
    expect(derivadas(m, "cliquesNoLink").cpmCents).toBe(5000);
  });

  it("imposto só existe quando informado", () => {
    expect(impostoCents(10000, null)).toBeNull();
    expect(impostoCents(10000, 13.83)).toBe(1383);
  });
});

describe("peças", () => {
  it("mesmo criativo junta; miniaturas quase iguais juntam; diferentes não", () => {
    const grupos = agruparEmPecas([
      { adId: "a", criativoId: "k1", hash: 0b1111n },
      { adId: "b", criativoId: "k1", hash: null },
      { adId: "c", criativoId: "k2", hash: 0b1110n },
      { adId: "d", criativoId: "k3", hash: (1n << 63n) - 1n },
      { adId: "e", criativoId: null, hash: null },
    ]);
    expect(grupos.get("b")).toBe(grupos.get("a"));
    expect(grupos.get("c")).toBe(grupos.get("a"));
    expect(grupos.get("d")).not.toBe(grupos.get("a"));
    expect(grupos.get("e")).toBe("e");
  });

  it("distância conta os bits diferentes", () => {
    expect(distancia(0b1010n, 0b0101n)).toBe(4);
    expect(distancia(7n, 7n)).toBe(0);
  });

  it("só busca imagem no CDN da plataforma, por https", () => {
    expect(urlDaPlataforma("https://scontent.xx.fbcdn.net/v/t45/abc.jpg")).toBe(true);
    expect(urlDaPlataforma("http://scontent.xx.fbcdn.net/a.jpg")).toBe(false);
    expect(urlDaPlataforma("https://169.254.169.254/latest")).toBe(false);
    expect(urlDaPlataforma("https://fbcdn.net.atacante.com/a.jpg")).toBe(false);
  });
});

describe("planilha", () => {
  it("sai no formato do Excel brasileiro: BOM, ponto e vírgula, vírgula decimal", () => {
    const csv = paraCsv(["Nome", "Valor"], [["Ação; teste", 12.5], ["x", 3]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Ação; teste";12,50');
    expect(csv).toContain("x;3\r\n");
  });

  it("nome de anúncio escrito como fórmula não executa", () => {
    expect(paraCsv(["a"], [["=HYPERLINK(\"x\")"]])).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it("planilha de peças soma os anúncios da mesma peça", () => {
    const r = montarRelatorio(
      entrada({
        anuncios: [anuncio("a1", "Vídeo A", "100", 10), anuncio("a2", "Vídeo A cópia", "50", 5), anuncio("b1", "Foto B", "30", 0)],
        pecaDoAnuncio: new Map([["a1", "a1"], ["a2", "a1"], ["b1", "b1"]]),
      }),
    );
    expect(r.pecas).toHaveLength(2);
    expect(r.pecas[0]!.anuncios).toBe(2);
    expect(r.pecas[0]!.m.gastoCents).toBe(15000);
    const p = montarPlanilha(r, "pecas");
    expect(p.nomeDoArquivo).toBe("pecas_2026-12-01_a_2026-12-10.csv");
    expect(p.conteudo.split("\r\n")[1]).toMatch(/^Vídeo A;2;/);
  });
});

describe("relatório", () => {
  it("o total vem da linha da conta quando ela existe (alcance de verdade)", () => {
    const r = montarRelatorio(entrada({ total: { spend: "300", impressions: "3000", reach: "1500", actions: [conversa(30)] } }));
    expect(r.total.alcance).toBe(1500);
    expect(r.resultado).toBe("conversas");
    expect(r.totalDerivadas.custoPorResultadoCents).toBe(1000);
    expect(r.totalDerivadas.frequencia).toBe(2);
  });

  it("sem a linha da conta, soma o primeiro recorte que veio", () => {
    const r = montarRelatorio(entrada({ campanhas: [], dias: [{ date_start: "2026-12-01", spend: "40" }, { date_start: "2026-12-02", spend: "60" }] }));
    expect(r.total.gastoCents).toBe(10000);
    expect(r.porDia.map((d) => d.fatiaPct)).toEqual([40, 60]);
  });

  it("a leitura cita o investimento com imposto e aponta peça com verba e sem resultado", () => {
    const r = montarRelatorio(
      entrada({
        impostoPct: 13.83,
        anuncios: [anuncio("a1", "Vídeo A", "200", 20), anuncio("b1", "Foto B", "100", 0)],
      }),
    );
    expect(r.investimentoComImpostoCents).toBe(30000 + 4149);
    expect(r.leitura[0]).toContain("com o imposto de 13,83%");
    expect(r.leitura.some((f) => f.includes('"Foto B"') && f.includes("sem nenhum resultado"))).toBe(true);
  });

  it("conta sem veiculação tem leitura de uma frase só", () => {
    const r = montarRelatorio(entrada({ campanhas: [] }));
    expect(r.leitura).toEqual(["A conta não teve veiculação no período: não há gasto nem resultado para ler."]);
  });

  it("vendas: só os anúncios desta conta somam, e quem chegou sem anúncio fica numa linha à parte", () => {
    const r = montarRelatorio(
      entrada({
        anuncios: [anuncio("a1", "Vídeo A", "100", 10)],
        funil: [
          { anuncio: "a1", titulo: null, leads: 10, engajaram: 8, ouviram_preco: 5, receberam_link: 4, compradores: 2, compras: 2, receita_cents: 26000 },
          { anuncio: "outra-conta", titulo: null, leads: 50, engajaram: 0, ouviram_preco: 0, receberam_link: 0, compradores: 9, compras: 9, receita_cents: 99000 },
          { anuncio: null, titulo: null, leads: 7, engajaram: 0, ouviram_preco: 0, receberam_link: 0, compradores: 1, compras: 1, receita_cents: 13000 },
        ],
      }),
    );
    expect(r.vendas?.receitaCents).toBe(26000);
    expect(r.vendas?.compradores).toBe(2);
    expect(r.vendas?.linhas.map((l) => l.nome)).toEqual(["Vídeo A", "Sem anúncio identificado"]);
    expect(r.vendas?.linhas[0]!.retorno).toBe(2.6);
  });
});

describe("público", () => {
  it("nomeia faixa e gênero como a Meta manda, inclusive o não informado", () => {
    expect(publico("25-34", "female")).toBe("mulheres de 25 a 34 anos");
    expect(publico("65+", "male")).toBe("homens de 65 anos ou mais");
    expect(publico("45-54", "unknown")).toBe("gênero não informado, 45 a 54 anos");
    expect(publico("Unknown", "unknown")).toBe("gênero não informado, idade não informada");
  });
});
