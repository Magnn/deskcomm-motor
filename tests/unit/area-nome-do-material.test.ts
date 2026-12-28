import { describe, expect, it } from "vitest";

import { nomeDoMaterial } from "@/lib/area-do-cliente/dados";

describe("nome do material na área", () => {
  it("usa a legenda quando há", () => {
    expect(nomeDoMaterial({ body: "  Guia das  combinações ", media_storage_path: "o/c/x/Bonus_01.pdf" })).toBe("Guia das combinações");
  });
  it("sem legenda, usa o nome do arquivo legível", () => {
    expect(nomeDoMaterial({ body: null, media_storage_path: "o/c/conteudo-1/Bonus_02_15_Tiragens_Prontas.pdf" })).toBe("Bônus: 15 Tiragens Prontas");
  });
  it("arquivo sem nome legível cai no rótulo genérico (null)", () => {
    expect(nomeDoMaterial({ body: "", media_storage_path: "o/c/x/1234.pdf" })).toBeNull();
    expect(nomeDoMaterial({ body: null, media_storage_path: null })).toBeNull();
  });
  it("⭐ arquivo guardado pelo id (UUID, hash) não vira nome: cai no rótulo genérico", () => {
    expect(nomeDoMaterial({ body: null, media_storage_path: "o/c/x/60ade05d-a095-4bc6-98ed-658ccaddb3c8.bin" })).toBeNull();
    expect(nomeDoMaterial({ body: "", media_storage_path: "o/c/x/7355fcf1-9008-40e8-8af1-334e435c9271.pdf" })).toBeNull();
    expect(nomeDoMaterial({ body: null, media_storage_path: "o/c/x/O_Codigo_da_Conexao_Ana_Rui.pdf" })).toBe("O Codigo da Conexao Ana Rui");
    expect(nomeDoMaterial({ body: null, media_storage_path: "o/c/x/cafe.pdf" })).toBe("cafe");
  });
});
