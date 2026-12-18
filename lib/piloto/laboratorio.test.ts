import { describe, expect, it } from "vitest";

import { contexto } from "@/lib/criativos/gerar";
import { textoDoSpec } from "@/lib/plataformas-de-anuncio/meta/anuncio-com-texto-novo";

import type { DecisaoDoPiloto } from "./decisoes";
import { briefingDaVariacao, julgarTeste, testesParaAbrir, textoDoAprendizado } from "./laboratorio";
import { laboratorioLigado } from "./modo";

const agora = new Date("2026-12-15T12:00:00Z");
const troca = (id: string, acao: DecisaoDoPiloto["acao"] = "trocar_criativo"): DecisaoDoPiloto => ({
  objetoTipo: "anuncio", objetoId: id, objetoNome: `Anúncio ${id}`, acao, motivo: "caiu", numeros: {},
});
const gasto = (reais: number, retorno: number) => ({ gastoCents: reais * 100, receitaCents: Math.round(reais * retorno * 100) });

describe("testesParaAbrir", () => {
  it("abre só para trocar_criativo, um por rodada", () => {
    const r = testesParaAbrir([troca("111", "pausar_anuncio"), troca("222"), troca("333")], [], agora);
    expect(r.map((d) => d.objetoId)).toEqual(["222"]);
  });

  it("não abre de novo com teste aberto nem fechado há menos de 14 dias", () => {
    const existentes = [
      { anuncioOriginalId: "222", estado: "no_ar" as const, encerradoEm: null },
      { anuncioOriginalId: "333", estado: "perdeu" as const, encerradoEm: "2026-12-10T00:00:00Z" },
    ];
    expect(testesParaAbrir([troca("222"), troca("333")], existentes, agora)).toEqual([]);
    const velho = [{ anuncioOriginalId: "333", estado: "perdeu" as const, encerradoEm: "2026-11-20T00:00:00Z" }];
    expect(testesParaAbrir([troca("333")], velho, agora).map((d) => d.objetoId)).toEqual(["333"]);
  });
});

describe("julgarTeste", () => {
  it("espera 7 dias e R$ 50 gastos", () => {
    expect(julgarTeste({ teste: gasto(200, 3), original: gasto(200, 1), retornoNaDecisao: 1.2, dias: 6 })).toBeNull();
    expect(julgarTeste({ teste: gasto(30, 3), original: gasto(200, 1), retornoNaDecisao: 1.2, dias: 10 })).toBeNull();
  });

  it("sem verba no prazo fecha sem veredito", () => {
    expect(julgarTeste({ teste: gasto(30, 3), original: gasto(200, 1), retornoNaDecisao: 1.2, dias: 28 })?.estado).toBe("sem_dado");
  });

  it("vence com 1,5× e 20% acima do original na mesma janela", () => {
    expect(julgarTeste({ teste: gasto(200, 2), original: gasto(200, 1.4), retornoNaDecisao: 1.2, dias: 7 })?.estado).toBe("venceu");
    // 1,6× contra 1,5×: acima do piso, mas não 20% melhor
    expect(julgarTeste({ teste: gasto(200, 1.6), original: gasto(200, 1.5), retornoNaDecisao: 1.2, dias: 7 })?.estado).toBe("empatou");
  });

  it("perde abaixo de 1× ou 20% abaixo do original", () => {
    expect(julgarTeste({ teste: gasto(200, 0.8), original: gasto(200, 0.9), retornoNaDecisao: 1.2, dias: 7 })?.estado).toBe("perdeu");
    expect(julgarTeste({ teste: gasto(200, 1.5), original: gasto(200, 2.5), retornoNaDecisao: 1.2, dias: 7 })?.estado).toBe("perdeu");
  });

  it("original parado na janela: a base é o retorno do dia da decisão", () => {
    const v = julgarTeste({ teste: gasto(200, 2), original: gasto(0, 0), retornoNaDecisao: 1.2, dias: 7 });
    expect(v).toMatchObject({ estado: "venceu", retornoBase: 1.2, retornoTeste: 2 });
  });
});

describe("textos", () => {
  it("o aprendizado diz quem venceu de quem, com os números", () => {
    const v = julgarTeste({ teste: gasto(200, 2), original: gasto(200, 1.4), retornoNaDecisao: 1.2, dias: 9 })!;
    const t = textoDoAprendizado({ angulo: { nome: "Volta dele", consciencia: "consciente_do_problema", gancho: "Ele sumiu?" }, original: "A1", veredito: v, gastoCents: 20000 });
    expect(t).toContain('"Volta dele" (consciente do problema, gancho "Ele sumiu?") VENCEU o anúncio "A1"');
    expect(t).toContain("2× contra 1,4×");
    // 18/12/2026: o gatilho entra na lição.
    const comGatilho = textoDoAprendizado({ angulo: { nome: "Volta dele", consciencia: "consciente_do_problema", gancho: "Ele sumiu?", gatilho: "curiosidade" }, original: "A1", veredito: v, gastoCents: 20000 });
    expect(comGatilho).toContain('(consciente do problema, gatilho curiosidade, gancho "Ele sumiu?")');
  });

  it("o briefing manda mudar o ângulo, não a promessa", () => {
    const b = briefingDaVariacao({ nome: "A1", titulo: "Leitura", texto: "x".repeat(2000) });
    expect(b.length).toBeLessThanOrEqual(600);
    expect(b).toContain("mude o ângulo e o gancho, não a promessa");
  });

  it("lê o texto do anúncio de imagem e de vídeo", () => {
    expect(textoDoSpec({ link_data: { message: " oi ", name: "T" } })).toEqual({ titulo: "T", texto: "oi" });
    expect(textoDoSpec({ video_data: { message: "v", title: "TV" } })).toEqual({ titulo: "TV", texto: "v" });
    expect(textoDoSpec(null)).toEqual({ titulo: null, texto: null });
  });

  it("o Estúdio recebe a biblioteca no prompt (o laço fecha)", () => {
    const b = { produto: "Leitura", objetivo: "venda" as const, quantidade: 1, dias: 60 };
    const voz = { compraram: [], naoCompraram: [] };
    expect(contexto(b, voz, [], ['O ângulo "X" PERDEU para "A1"'])).toContain('O QUE OS TESTES DESTA CONTA JÁ ENSINARAM');
    expect(contexto(b, voz, [])).not.toContain("JÁ ENSINARAM");
  });
});

describe("laboratorioLigado", () => {
  it("só com o piloto ligado e a chave explícita", () => {
    expect(laboratorioLigado({ piloto_trafego: { modo: "sombra", laboratorio: true } })).toBe(true);
    expect(laboratorioLigado({ piloto_trafego: { modo: "sombra" } })).toBe(false);
    expect(laboratorioLigado({ piloto_trafego: { modo: "desligado", laboratorio: true } })).toBe(false);
    expect(laboratorioLigado(null)).toBe(false);
  });
});
