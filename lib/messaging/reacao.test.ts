import { describe, expect, it } from "vitest";
import { ehEmojiDeReacao, separarReacaoDaMarca } from "./reacao";

describe("reação da agente pela marca (04/12/2026)", () => {
  it("aceita um emoji só, com tom de pele e variação", () => {
    for (const e of ["🙏", "❤️", "👍🏽", "🙏🏻", "👩‍❤️‍👨"]) expect(ehEmojiDeReacao(e)).toBe(true);
    for (const e of ["", "ok", "🙏🙏 obrigada", "sim"]) expect(ehEmojiDeReacao(e)).toBe(false);
  });

  it("tira a marca do texto e devolve o emoji", () => {
    expect(separarReacaoDaMarca("[[REAGIR: 🙏]]\nQue bom, meu bem.")).toEqual({ texto: "Que bom, meu bem.", emoji: "🙏" });
    expect(separarReacaoDaMarca("Fico feliz! [[reagir:❤️]]")).toEqual({ texto: "Fico feliz!", emoji: "❤️" });
  });

  it("marca inválida some do texto e não reage", () => {
    expect(separarReacaoDaMarca("[[REAGIR: obrigada]] Oi")).toEqual({ texto: "Oi", emoji: null });
    expect(separarReacaoDaMarca("Sem marca")).toEqual({ texto: "Sem marca", emoji: null });
  });
});
