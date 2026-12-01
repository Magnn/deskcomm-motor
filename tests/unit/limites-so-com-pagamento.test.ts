import { describe, expect, it } from "vitest";
import { fraseSoDeQuemPagou } from "@/lib/limites/so-com-pagamento";
import { limitesSchema } from "@/lib/limites/tipos";
import { blocoDeLimites } from "@/lib/limites/bloco-do-prompt";

const FRASES = ["firmei", "já está firmado", "nas minhas mãos"];

describe("frases só de quem pagou", () => {
  it("barra quem não pagou, sem acento e sem caixa (casos de 01/12/2026)", () => {
    expect(fraseSoDeQuemPagou("Eu firmei o seu nome e o do Raimundo no meu altar", FRASES, false)).toBe("firmei");
    expect(fraseSoDeQuemPagou("Deixa esse nó entre você e o Sandro nas minhas maos.", FRASES, false)).toBe("nas minhas mãos");
    expect(fraseSoDeQuemPagou("Seu pedido JA ESTA FIRMADO", FRASES, false)).toBe("já está firmado");
  });

  it("deixa passar o futuro, palavra maior e quem pagou", () => {
    expect(fraseSoDeQuemPagou("Na primeira noite eu firmo os dois nomes no altar", FRASES, false)).toBeNull();
    expect(fraseSoDeQuemPagou("os nomes firmeiros", FRASES, false)).toBeNull();
    expect(fraseSoDeQuemPagou("Eu firmei o seu nome", FRASES, true)).toBeNull();
    expect(fraseSoDeQuemPagou("Eu firmei o seu nome", [], false)).toBeNull();
  });

  it("config antiga sem o campo segue válida, e a lista entra no bloco do prompt", () => {
    const antiga = limitesSchema.parse({ enabled: true, nunca_diz: ["x"], evita_assuntos: [] });
    expect(antiga.so_com_pagamento).toEqual([]);
    expect(blocoDeLimites(antiga)).not.toContain("Só para quem já pagou");
    const nova = limitesSchema.parse({ enabled: true, nunca_diz: [], evita_assuntos: [], so_com_pagamento: FRASES });
    expect(blocoDeLimites(nova)).toContain("Só para quem já pagou");
  });
});
