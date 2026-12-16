import { describe, expect, it } from "vitest";

import { montarCatalogo } from "./guias";

const n = (telefone: string, extra: Partial<{ displayName: string | null; nomeNoPerfil: string | null; foto: string | null }> = {}) => ({
  telefone,
  displayName: null,
  nomeNoPerfil: null,
  foto: null,
  ...extra,
});

describe("montarCatalogo", () => {
  it("um cartão por telefone, com o link do WhatsApp e a mensagem pronta", () => {
    const c = montarCatalogo([n("+55 69 98110-5416", { displayName: "Esmeralda" }), n("5569981105416")], "Olá! Vim pela minha área.");
    expect(c).toHaveLength(1);
    expect(c[0]).toEqual({ nome: "Esmeralda", especialidade: null, frase: null, link: "https://wa.me/5569981105416?text=Ol%C3%A1!%20Vim%20pela%20minha%20%C3%A1rea.", foto: null });
  });

  it("o nome do perfil do aparelho vence o aprovado na Meta; sem nenhum, o número", () => {
    const c = montarCatalogo([n("+1", { displayName: "Meta", nomeNoPerfil: "Estela" }), n("+2", { displayName: "  " })], "oi");
    expect(c.map((g) => g.nome)).toEqual(["Estela", "+2"]);
  });

  it("dois números com o mesmo nome viram um cartão só (o primeiro do rodízio)", () => {
    const c = montarCatalogo(
      [n("+1", { nomeNoPerfil: "Cigana Esmeralda" }), n("+2", { nomeNoPerfil: "Madame Antanelli" }), n("+3", { nomeNoPerfil: "cigana esmeralda " })],
      "oi",
    );
    expect(c.map((g) => [g.nome, g.link.slice(14, 15)])).toEqual([["Cigana Esmeralda", "1"], ["Madame Antanelli", "2"]]);
  });

  it("número vazio não vira cartão", () => {
    expect(montarCatalogo([n("")], "oi")).toEqual([]);
  });

  it("o nome é o do perfil do WhatsApp (o da conversa); o perfil da vitrine traz especialidade e frase", () => {
    const c = montarCatalogo(
      [{ id: "11111111-1111-4111-8111-111111111111", telefone: "+55 69 98110-5416", displayName: "Esmeralda Incoasul Atendimento", nomeNoPerfil: "Cigana Esmeralda", foto: null }],
      "oi",
      { "11111111-1111-4111-8111-111111111111": { especialidade: "Amor e reconciliação", frase: "Eu leio o que o seu coração não diz." } },
    );
    expect(c[0]).toMatchObject({ nome: "Cigana Esmeralda", especialidade: "Amor e reconciliação", frase: "Eu leio o que o seu coração não diz." });
  });
});
