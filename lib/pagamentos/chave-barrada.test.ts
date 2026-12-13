import { describe, expect, it } from "vitest";

import { bancoBarrouAChave, chaveBarradaNaConversa } from "./chave-barrada";

const CHAVE = "69993677810";
const agora = new Date("2026-12-13T20:00:00Z");
const msg = (direction: string, body: string, sent_at = "2026-12-13T19:50:00Z") => ({ direction, body, sent_at });

describe("bancoBarrouAChave", () => {
  it.each([
    "A chave está com alerta de golpe",
    "No banco tem dinheiro, só na hora de fazer o pix está tanto como golpe.",
    "Travou deu como golpe",
    "Veio esse nome mesmo\nMais banco deu aviso de golpista",
    "O banco não libera fazer, tem outra chave",
    'O cliente enviou uma captura de tela de um aplicativo bancário exibindo uma mensagem de "Alerta de golpe!".',
  ])("pega o que as clientes disseram em 13/12: %s", (t) => expect(bancoBarrouAChave(t)).toBe(true));

  it.each([
    "Só pago depois do resultado porque até agora só tomei golpe",
    "Desconfio de golpe",
    "Eu tô sem pix hoje",
    "E você acredita que eu levei um golpe de 70 reais nisso daí",
  ])("não confunde desconfiança ou falta de dinheiro: %s", (t) => expect(bancoBarrouAChave(t)).toBe(false));
});

describe("chaveBarradaNaConversa", () => {
  it("chave enviada e depois o banco barrou", () => {
    expect(chaveBarradaNaConversa([msg("outbound", CHAVE), msg("inbound", "Travou deu como golpe")], CHAVE, agora)).toBe(true);
  });
  it("reclamação antes da chave sair não conta", () => {
    expect(chaveBarradaNaConversa([msg("inbound", "Travou deu como golpe"), msg("outbound", CHAVE)], CHAVE, agora)).toBe(false);
  });
  it("mais de 7 dias atrás não conta", () => {
    const velho = "2026-12-01T10:00:00Z";
    expect(chaveBarradaNaConversa([msg("outbound", CHAVE, velho), msg("inbound", "deu como golpe", velho)], CHAVE, agora)).toBe(false);
  });
  it("sem chave principal, nada", () => {
    expect(chaveBarradaNaConversa([msg("outbound", CHAVE), msg("inbound", "deu como golpe")], null, agora)).toBe(false);
  });
});
