/** O preço cheio do produto à parte não vira entrada do trabalho (Sonia, 01/01/2027). */
import { describe, expect, it } from "vitest";

import { entradaImediata } from "./estado-da-negociacao";
import { blocoDoPrecoDoAvulso, ePrecoDoAvulsoDePe } from "./preco-do-avulso";

const c = { list_price_cents: 13000, min_down_payment_cents: 1000, steps: [{ price_cents: 10000 }, { price_cents: 6000 }, { price_cents: 5000 }] } as never as Parameters<typeof entradaImediata>[0];
const extras = [
  { name: "Sinastria Amorosa", price_cents: 6700, report: { title: "O Código da Conexão" } },
  { name: "Pergunta nova", price_cents: 2700 },
  { name: "Leitura Completa", price_cents: 5000 },
] as never as Parameters<typeof ePrecoDoAvulsoDePe>[1];
const ag = (body: string) => ({ direction: "outbound", body });
const ela = (body: string) => ({ direction: "inbound", body });
const TRABALHO = ag("O seu trabalho é *R$ 130*, uma vez só.");
const CODIGO = [ag("Eu monto o *Código da Conexão*. E são *R$ 67*, uma vez só.\nPra pagar no Pix (*R$ 67 (Sinastria Amorosa)*)"), ag("62917956000100")];
const sonia = [TRABALHO, ela("sim"), ...CODIGO, ela("hoje eu não tenho esse valor"), ag("Sem problema nenhum."), ela("Até eu tenho R$ 67,00, mas a lotérica só abre segunda-feira")];

describe("ePrecoDoAvulsoDePe", () => {
  it("⭐ 'tenho R$ 67' depois do produto de R$ 67 não é entrada do trabalho", () => {
    expect(entradaImediata(c, sonia)?.restanteCents).toBe(6300); // a leitura que errou
    expect(ePrecoDoAvulsoDePe(c, extras, sonia, 6700)).toBe(true);
  });
  it("continua valendo depois de uma falsa entrada já dita", () => {
    expect(ePrecoDoAvulsoDePe(c, extras, [...sonia, ag("Fechado: você entra com R$ 67 agora e o restante de R$ 63 depois"), ela("tá bom")], 6700)).toBe(true);
  });
  it("a pergunta de R$ 27 sem o nome também conta", () => {
    expect(ePrecoDoAvulsoDePe(c, extras, [TRABALHO, ela("caro"), ag("Por *R$ 27* eu respondo aqui. Quer?"), ela("tenho 27")], 2700)).toBe(true);
  });
  it("só o trabalho na mesa: o valor dela segue sendo entrada", () => {
    expect(ePrecoDoAvulsoDePe(c, extras, [TRABALHO, ela("só tenho 67")], 6700)).toBe(false);
  });
  it("o trabalho voltou para a mesa depois do produto à parte: é entrada", () => {
    expect(ePrecoDoAvulsoDePe(c, extras, [...CODIGO, ela("não"), TRABALHO, ela("só tenho 67")], 6700)).toBe(false);
  });
  it("valor que também é degrau do trabalho só conta com o nome do produto", () => {
    expect(ePrecoDoAvulsoDePe(c, extras, [TRABALHO, ela("caro"), ag("Faço por R$ 50"), ela("tenho 50")], 5000)).toBe(false);
    expect(ePrecoDoAvulsoDePe(c, extras, [TRABALHO, ela("caro"), ag("A Leitura Completa é R$ 50"), ela("tenho 50")], 5000)).toBe(true);
  });
  it("valor diferente do preço do produto segue como antes", () => {
    expect(ePrecoDoAvulsoDePe(c, extras, sonia, 4000)).toBe(false);
    expect(ePrecoDoAvulsoDePe(c, extras, sonia, null)).toBe(false);
  });
});

it("o bloco diz que não há restante", () => {
  expect(blocoDoPrecoDoAvulso(6700)).toContain("não existe restante");
  expect(blocoDoPrecoDoAvulso(null)).toBe("");
});
