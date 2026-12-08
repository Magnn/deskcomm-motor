import { describe, expect, it } from "vitest";

import { veioPorIndicacao } from "@/lib/preco/porta-de-entrada";

import { codigoNaFala, fraseDaIndicacao, linkDaIndicacao } from "./indicacao";

describe("a indicação pelo link pessoal", () => {
  it("o link abre o WhatsApp da empresa com a frase e o código", () => {
    const link = linkDaIndicacao("+55 69 8108-7471", "Ana", "K7QX2M")!;
    expect(link.startsWith("https://wa.me/556981087471?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1]!)).toBe("Oi! Vim pela indicação de Ana (código K7QX2M)");
  });

  it("sem WhatsApp ou com código fora do formato, sem link", () => {
    expect(linkDaIndicacao(null, "Ana", "K7QX2M")).toBeNull();
    expect(linkDaIndicacao("556981087471", "Ana", "K0QX2M")).toBeNull();
  });

  it("a frase é reconhecida como indicação pela agente e o código volta igual", () => {
    for (const nome of ["Ana", null]) {
      const frase = fraseDaIndicacao(nome, "K7QX2M");
      expect(veioPorIndicacao([{ direction: "inbound", body: frase }])).toBe(true);
      expect(codigoNaFala(frase)).toBe("K7QX2M");
    }
    expect(codigoNaFala("meu código é abc123")).toBeNull();
  });
});
