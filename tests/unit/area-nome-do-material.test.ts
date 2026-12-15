import { describe, expect, it } from "vitest";

import { nomeDoMaterial } from "@/lib/area-do-cliente/dados";

describe("nome do material na área", () => {
  it("usa a legenda quando há", () => {
    expect(nomeDoMaterial({ body: "  Guia das  combinações ", media_storage_path: "o/c/x/Bonus_01.pdf" })).toBe("Guia das combinações");
  });
  it("sem legenda, usa o nome do arquivo legível", () => {
    expect(nomeDoMaterial({ body: null, media_storage_path: "o/c/conteudo-1/Bonus_02_15_Tiragens_Prontas.pdf" })).toBe("Bonus 02 15 Tiragens Prontas");
  });
  it("arquivo sem nome legível cai no rótulo genérico (null)", () => {
    expect(nomeDoMaterial({ body: "", media_storage_path: "o/c/x/1234.pdf" })).toBeNull();
    expect(nomeDoMaterial({ body: null, media_storage_path: null })).toBeNull();
  });
});
