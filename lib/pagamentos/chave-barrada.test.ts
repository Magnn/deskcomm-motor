import { describe, expect, it } from "vitest";

import { bancoBarrouAChave, chaveBarradaNaConversa, chaveRecusadaNaConversa, naoDeuComAChave } from "./chave-barrada";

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

  // 19/12/2026, com a chave CNPJ: o app mostrou a chave como denunciada e a cliente desistiu.
  it.each(["Quando eu vou fazer o pix  está denunciado   está faltando  se fizer o pix vou perder o dinheiro", "a chave aparece como denunciada"])(
    "pega a chave denunciada (19/12): %s",
    (t) => expect(bancoBarrouAChave(t)).toBe(true),
  );
  it.each(["Ou me responde ou denuncio", "vou denunciar esse perfil"])("ameaça de denúncia não é chave barrada: %s", (t) =>
    expect(bancoBarrouAChave(t)).toBe(false),
  );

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

describe("não consigo com essa chave (18/12/2026)", () => {
  it.each(["Não está dando certo essa chave", "Não tém outra chave pix não", "Não consigo mandar 0 pix com está chave me desculpe", "Não  consigo  mandar 0 pix com está  chave  me desculpe", "tem outra chave?", "a chave não aparece aqui", "não aceita essa chave"])("pega: %s", (f) => {
    expect(naoDeuComAChave(f)).toBe(true);
  });
  it.each(["qual a chave?", "manda a chave", "vou pagar amanhã", "essa chave tá no nome de quem?", "As coisas não esta dando certo", "Mae e as 3 chave da conexão"])("não pega: %s", (f) => {
    expect(naoDeuComAChave(f)).toBe(false);
  });
  it("só conta depois de a chave sair na conversa", () => {
    const agora = new Date("2026-12-18T19:00:00Z");
    const chave = "62917956000100";
    expect(chaveRecusadaNaConversa([{ direction: "inbound", body: "tem outra chave?", sent_at: "2026-12-18T18:00:00Z" }], chave, agora)).toBe(false);
    expect(
      chaveRecusadaNaConversa(
        [
          { direction: "outbound", body: chave, sent_at: "2026-12-18T17:00:00Z" },
          { direction: "inbound", body: "Não tém outra chave pix não", sent_at: "2026-12-18T18:00:00Z" },
        ],
        chave,
        agora,
      ),
    ).toBe(false);
  });
});

describe("repete a chave antes de trocar (21/12/2026)", () => {
  const agora = new Date("2026-12-21T20:30:00Z");
  const chave = "62917956000100";
  const copiaECola = `00020126360014br.gov.bcb.pix0114${chave}520400005303986540567.005802BR`;
  const m = (direction: string, body: string, hora: string) => ({ direction, body, sent_at: `2026-12-21T${hora}:00Z` });
  // A conversa da Glaci, com as falas dela como vieram.
  const glaci = [
    m("outbound", chave, "12:31"),
    m("inbound", "Olá. Vc tem outra chave Pix?", "19:57"),
    m("inbound", "Essa não dá certo", "19:58"),
    m("inbound", "Tá como chave não localizada", "19:58"),
  ];

  it.each(["Essa não dá certo", "Tá como chave não localizada", "Chave não localizada"])("pega: %s", (f) => expect(naoDeuComAChave(f)).toBe(true));

  it("⭐ a primeira reclamação NÃO troca: a chave ainda não foi repetida", () => {
    expect(chaveRecusadaNaConversa(glaci, chave, agora)).toBe(false);
  });
  it("⭐ repetiu a chave (copia e cola) e ela reclamou de novo → troca", () => {
    expect(chaveRecusadaNaConversa([...glaci, m("outbound", copiaECola, "20:00"), m("inbound", "Chave não localizada", "20:02")], chave, agora)).toBe(true);
  });
  it("respondeu sem repetir a chave: a segunda reclamação ainda não troca", () => {
    expect(chaveRecusadaNaConversa([...glaci, m("outbound", "Me diz o que aparece na tela", "20:00"), m("inbound", "Chave não localizada", "20:02")], chave, agora)).toBe(false);
  });
  it("banco alertou golpe: troca na hora, sem repetir", () => {
    expect(chaveRecusadaNaConversa([m("outbound", chave, "12:31"), m("inbound", "deu alerta de golpe", "19:57")], chave, agora)).toBe(true);
  });
});
