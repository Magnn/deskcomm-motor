import { describe, expect, it } from "vitest";

import { cenasDoRoteiro } from "./video";

describe("cenasDoRoteiro — o roteiro do Estúdio no formato do produtor de vídeo", () => {
  const roteiro = [
    { fala: "Relação esfria. Dinheiro some.", na_tela: "tudo na mesma época", imagem: "mão no celular", busca_do_video: "woman phone night" },
    { fala: "Não é azar, é algo travado.", na_tela: "travado", imagem: "cartas na mesa", busca_do_video: "tarot cards table" },
    { fala: "A primeira leitura é por minha conta.", na_tela: "primeira leitura grátis", imagem: "WhatsApp abrindo" },
  ];
  it("gancho na primeira, cta na última, batida no meio", () => {
    expect(cenasDoRoteiro(roteiro).map((c) => c.efeito)).toEqual(["gancho", "batida", "cta"]);
  });
  it("destaca palavra da tela que é dita; sem nenhuma, a mais longa da fala", () => {
    const [a, b, c] = cenasDoRoteiro(roteiro);
    expect(b!.destaque).toEqual(["travado"]);
    expect(c!.destaque).toEqual(["primeira", "leitura"]);
    expect(a!.destaque).toEqual(["dinheiro"]);
  });
  it("sem busca em inglês (roteiro antigo), usa a descrição da imagem", () => {
    expect(cenasDoRoteiro(roteiro)[2]!.broll).toBe("WhatsApp abrindo");
  });
});
