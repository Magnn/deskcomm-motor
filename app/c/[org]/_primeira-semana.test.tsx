import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PASSOS_DA_SEMANA, primeiraSemana, type PassoDaSemana } from "@/lib/area-do-cliente/primeira-semana";

import { PrimeiraSemanaNaArea } from "./_primeira-semana";
import { textosDaPrimeiraSemana } from "./_textos";

const tx = textosDaPrimeiraSemana((s) => s);
const todos = Object.fromEntries(PASSOS_DA_SEMANA.map((s) => [s, true])) as Record<PassoDaSemana, boolean>;
const html = (diasDeVisita: number, feitos: Partial<Record<PassoDaSemana, boolean>>) =>
  renderToStaticMarkup(<PrimeiraSemanaNaArea s={primeiraSemana({ diasDeVisita, disponiveis: todos, feitos })!} guia="Esmeralda" tx={tx} />);

describe("jornada da primeira semana na tela", () => {
  it("o passo do dia com o porquê na voz da guia e o botão", () => {
    const h = html(3, { carta: true });
    expect(h).toContain("Sua primeira semana · Dia 3 de 7");
    expect(h).toContain("Escreva uma linha no diário");
    expect(h).toContain("Fazer agora");
    expect(h).not.toContain("{guia}");
  });

  it("feito hoje: diz o que abre amanhã, sem botão", () => {
    const h = html(1, { carta: true });
    expect(h).toContain("area-primeira-semana-feito");
    expect(h).toContain("Amanhã: Ligue o aviso da sua carta");
    expect(h).not.toContain("Fazer agora");
  });

  it("passo de outra aba vira link para a aba; completa leva ao que ela lembra", () => {
    expect(html(7, {})).toContain('href="?aba=conversa"');
    expect(html(7, {})).toContain("Conte para Esmeralda como foi a sua semana");
    const completa = html(5, Object.fromEntries(PASSOS_DA_SEMANA.map((s) => [s, true])));
    expect(completa).toContain("Você completou a sua primeira semana");
    expect(completa).toContain('href="?aba=trabalho"');
  });
});
