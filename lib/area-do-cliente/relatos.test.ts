import { describe, expect, it } from "vitest";

import type { Compra } from "./dados";
import { compraParaPerguntar, respostaValida } from "./relatos";

const AGORA = new Date("2026-12-16T12:00:00Z");
const diasAtras = (n: number) => new Date(AGORA.getTime() - n * 86_400_000).toISOString();
const compra = (id: string, dias: number, extra: Partial<Compra> = {}): Compra => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  produto: "Abertura do Coração",
  valor_cents: 13000,
  currency: "BRL",
  quando: diasAtras(dias),
  estornada: false,
  ...extra,
});

describe("compraParaPerguntar", () => {
  it("antes do sétimo dia não pergunta; depois, pergunta", () => {
    expect(compraParaPerguntar([compra("1", 6)], new Set(), AGORA)).toBeNull();
    expect(compraParaPerguntar([compra("1", 7)], new Set(), AGORA)?.id).toMatch(/1$/);
  });

  it("escolhe a mais recente da janela, pula a respondida, a estornada, a pequena e a velha", () => {
    const lista = [compra("1", 10), compra("2", 8), compra("3", 61), compra("4", 9, { estornada: true }), compra("5", 9, { valor_cents: 500 })];
    expect(compraParaPerguntar(lista, new Set(), AGORA)?.id).toMatch(/2$/);
    expect(compraParaPerguntar(lista, new Set([lista[1]!.id]), AGORA)?.id).toMatch(/1$/);
    expect(compraParaPerguntar(lista, new Set([lista[0]!.id, lista[1]!.id]), AGORA)).toBeNull();
  });
});

describe("respostaValida", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  it("'ainda não' descarta texto e autorização", () => {
    expect(respostaValida({ compra_id: id, aconteceu: false, texto: "x".repeat(10), pode_mostrar: true })).toEqual({ compraId: id, aconteceu: false, texto: null, podeMostrar: false });
  });

  it("autorizar sem contar nada não autoriza", () => {
    expect(respostaValida({ compra_id: id, aconteceu: true, pode_mostrar: true })?.podeMostrar).toBe(false);
    expect(respostaValida({ compra_id: id, aconteceu: true, texto: "Ele me procurou!", pode_mostrar: true })?.podeMostrar).toBe(true);
  });

  it("recusa id inválido e texto grande demais", () => {
    expect(respostaValida({ compra_id: "x", aconteceu: true })).toBeNull();
    expect(respostaValida({ compra_id: id, aconteceu: true, texto: "a".repeat(401) })).toBeNull();
  });
});

describe("inicioDoDiaNoFuso", () => {
  it("meia-noite de Brasília é 03:00 UTC; de Tóquio, 15:00 UTC da véspera", async () => {
    const { inicioDoDiaNoFuso } = await import("./relatos");
    expect(inicioDoDiaNoFuso("2026-12-16", "America/Sao_Paulo").toISOString()).toBe("2026-12-16T03:00:00.000Z");
    expect(inicioDoDiaNoFuso("2026-12-16", "Asia/Tokyo").toISOString()).toBe("2026-12-15T15:00:00.000Z");
  });
});
