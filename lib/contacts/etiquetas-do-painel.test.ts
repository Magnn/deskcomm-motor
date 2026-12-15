import { describe, expect, it } from "vitest";

import { etiquetasDoPainel, nomeLegivel } from "./etiquetas-do-painel";

describe("etiquetas do painel da conversa", () => {
  it("separa o que ela comprou das chaves de sistema (o caso real que virou parede de códigos)", () => {
    const r = etiquetasDoPainel([
      "pago", "produto:abertura-do-coracao", "compra:manual-comprovante-E60746948202612061456A0153TnB9PM",
      "cliente", "abertura-do-coracao-pago", "produto:lua-nova-do-mes",
      "compra:manual-comprovante-E60746948202612081545A0153gC67Cw", "extra:sinastria-amorosa",
      "extra:leitura-so-da-volta", "vip",
    ]);
    expect(r.ehCliente).toBe(true);
    expect(r.produtos).toEqual(["Abertura do coração", "Lua nova do mês"]);
    expect(r.extras).toEqual(["Sinastria amorosa", "Leitura só da volta"]);
    expect(r.livres).toEqual(["vip"]);
    expect(r.comprovantes).toBe(2);
    expect(r.tecnicas).toEqual(expect.arrayContaining(["pago", "cliente", "abertura-do-coracao-pago"]));
    expect(r.tecnicas).toHaveLength(5);
  });

  it("'-pago' sem o produto correspondente é etiqueta da equipe, não some", () => {
    expect(etiquetasDoPainel(["quase-pago"]).livres).toEqual(["quase-pago"]);
  });

  it("quem só pagou um extra também é cliente; quem não pagou nada é lead", () => {
    expect(etiquetasDoPainel(["extra:corte-de-lacos"]).ehCliente).toBe(true);
    expect(etiquetasDoPainel(["interessada"]).ehCliente).toBe(false);
  });

  it("nome legível devolve os acentos mais comuns", () => {
    expect(nomeLegivel("oracao-de-protecao")).toBe("Oração de proteção");
    expect(nomeLegivel("corte_de_lacos")).toBe("Corte de laços");
  });
});
