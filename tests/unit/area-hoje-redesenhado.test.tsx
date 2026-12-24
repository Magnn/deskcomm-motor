/**
 * O HOJE REDESENHADO (`config.hoje_redesenhado`, itens 8 a 15 do estudo de 22/12/2026): as regras puras e o desenho
 * das peças que mudam. Desligado, nada muda — os testes de sempre do Hoje seguem valendo para o caminho de antes.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { configDaAreaSchema } from "@/lib/area-do-cliente/config";
import { SINAIS_A_VISTA, respostaNaoLida, sinaisEmOrdemDeUso } from "@/lib/area-do-cliente/hoje-redesenhado";
import { PASSOS_DA_SEMANA, primeiraSemana, type PassoDaSemana } from "@/lib/area-do-cliente/primeira-semana";
import { TIPOS_DE_SINAL } from "@/lib/area-do-cliente/sinais";

import { PrimeiraSemanaNaArea } from "@/app/c/[org]/_primeira-semana";
import { RitualDeHoje } from "@/app/c/[org]/_ritual";
import { textosDaPrimeiraSemana, textosDoRitual } from "@/app/c/[org]/_textos";

const id = (s: string) => s;

describe("o interruptor", () => {
  it("ausente é desligado e o painel pode gravar", () => {
    expect(configDaAreaSchema.parse({}).hoje_redesenhado).toBeUndefined();
    expect(configDaAreaSchema.parse({ hoje_redesenhado: true }).hoje_redesenhado).toBe(true);
  });
});

describe("sinais em ordem de uso", () => {
  it("os mais marcados primeiro; empate e nunca marcado seguem a ordem de sempre", () => {
    const ordem = sinaisEmOrdemDeUso(["sumiu", "sonhei", "sumiu", "bloqueou", "sonhei", "sumiu", "mandou_mensagem"]);
    expect(ordem.slice(0, SINAIS_A_VISTA)).toEqual(["sumiu", "sonhei", "mandou_mensagem", "bloqueou"]);
    expect([...ordem].sort()).toEqual([...TIPOS_DE_SINAL].sort());
  });

  it("sem nenhum marcado, a ordem de sempre; tipo desconhecido não entra", () => {
    expect(sinaisEmOrdemDeUso([])).toEqual([...TIPOS_DE_SINAL]);
    expect(sinaisEmOrdemDeUso(["inventado", "inventado"])).toEqual([...TIPOS_DE_SINAL]);
  });
});

describe("a resposta não lida", () => {
  const m = (texto: string, quando: string, extra: Partial<{ de: "voce" | "empresa"; noApp: boolean; status: "lida" | "entregue" }> = {}) => ({
    de: "empresa" as const,
    noApp: true,
    status: "entregue" as const,
    texto,
    quando,
    ...extra,
  });

  it("a mais recente da guia, entregue no app e ainda não lida", () => {
    expect(respostaNaoLida([m("antiga", "2026-12-24T10:00:00Z"), m("nova", "2026-12-24T11:00:00Z"), m("dela", "2026-12-24T12:00:00Z", { de: "voce" })])).toEqual({ texto: "nova" });
  });

  it("lida, fora do app ou sem texto não contam", () => {
    expect(respostaNaoLida([m("lida", "2026-12-24T10:00:00Z", { status: "lida" }), m("pelo canal", "2026-12-24T11:00:00Z", { noApp: false }), m("  ", "2026-12-24T12:00:00Z")])).toBeNull();
  });
});

describe("o ritual redesenhado", () => {
  const tr = textosDoRitual(id);
  const html = (redesenho: boolean, passos = [{ passo: "carta" as const, feito: false }, { passo: "diario" as const, feito: false }, { passo: "conversa" as const, feito: false }]) =>
    renderToStaticMarkup(
      createElement(RitualDeHoje, {
        inicial: passos,
        carta: createElement("div", { "data-testid": "carta-de-teste" }),
        diario: createElement("div"),
        nomeDaGuia: "Esmeralda",
        tr,
        redesenho: redesenho ? { fimSobreEla: "Hoje a sua carta foi A Estrela." } : undefined,
      }),
    );

  it("a carta vem antes da linha 1·2·3 e a conversa perde o 'Opcional'", () => {
    const novo = html(true);
    expect(novo).toContain('class="order-1"');
    expect(novo).not.toContain("Opcional");
    const antigo = html(false);
    expect(antigo).not.toContain("order-1");
    expect(antigo).toContain("Opcional");
  });

  it("o fim da visita diz algo sobre ela e deixa o laço para amanhã", () => {
    const feitos = [{ passo: "carta" as const, feito: true }, { passo: "diario" as const, feito: true }, { passo: "conversa" as const, feito: false }];
    const fim = html(true, feitos);
    expect(fim).toContain("area-ritual-sobre-ela");
    expect(fim).toContain("Hoje a sua carta foi A Estrela.");
    expect(fim).toContain("Amanhã tem carta nova esperando por você.");
    expect(html(false, feitos)).not.toContain("area-ritual-sobre-ela");
  });
});

describe("a primeira semana com o primeiro passo marcado", () => {
  const tx = textosDaPrimeiraSemana(id);
  const todos = Object.fromEntries(PASSOS_DA_SEMANA.map((s) => [s, true])) as Record<PassoDaSemana, boolean>;
  const s = primeiraSemana({ diasDeVisita: 1, disponiveis: todos, feitos: {} })!;

  it("'Você entrou' marcado e um traço a mais preenchido; o dia continua o mesmo", () => {
    const novo = renderToStaticMarkup(createElement(PrimeiraSemanaNaArea, { s, guia: "Esmeralda", tx, entradaMarcada: true }));
    const antigo = renderToStaticMarkup(createElement(PrimeiraSemanaNaArea, { s, guia: "Esmeralda", tx }));
    expect(novo).toContain("Você entrou");
    expect(novo).toContain("Dia 1 de 7");
    expect((novo.match(/<li /g) ?? []).length).toBe((antigo.match(/<li /g) ?? []).length + 1);
    expect(antigo).not.toContain("Você entrou");
  });
});
