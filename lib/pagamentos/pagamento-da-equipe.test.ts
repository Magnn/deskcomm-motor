import { describe, expect, it } from "vitest";

import { blocoDoPagamentoDaEquipe, pagamentoDaEquipeSemAviso, recusaSemAvisoDoPagamento } from "./pagamento-da-equipe";

const agora = new Date("2026-12-14T20:00:00Z");
const elaine = { valorCents: 10000, produto: "Abertura do Coração", registradoEm: new Date("2026-12-14T19:45:00Z") };

describe("pagamento lançado pela equipe chega à agente (Elaine, 14/12/2026)", () => {
  it("registrado e ainda não anunciado: avisa", () => {
    const falas = [{ direction: "outbound", body: "Fica em paz, que eu te chamo assim que a confirmação chegar.", sent_at: "2026-12-14T19:47:00Z" }];
    expect(pagamentoDaEquipeSemAviso(elaine, falas, agora)).toEqual(elaine);
    expect(blocoDoPagamentoDaEquipe(elaine)).toMatch(/ACABOU DE CAIR[\s\S]*R\$\s?100,00[\s\S]*É A ENTREGA/);
  });
  it("a agente já disse que caiu depois do registro: não repete", () => {
    const falas = [{ direction: "outbound", body: "Chegou, meu bem! O seu Pix caiu aqui.", sent_at: "2026-12-14T19:50:00Z" }];
    expect(pagamentoDaEquipeSemAviso(elaine, falas, agora)).toBeNull();
  });
  it("registro antigo (mais de 2 h) não reabre a conversa", () => {
    expect(pagamentoDaEquipeSemAviso({ ...elaine, registradoEm: new Date("2026-12-13T10:00:00Z") }, [], agora)).toBeNull();
  });
  it("⭐ Nicinha (21/12): o restante das 11:04 não vira 'o seu Pix caiu' às 14:28", () => {
    const nicinha = { valorCents: 4000, produto: "Acompanhamento do mês (ver o que liberar)", registradoEm: new Date("2026-12-21T14:04:00Z") };
    const falas = [{ direction: "outbound", body: "Recebi o comprovante do restante, Nicinha, obrigada. Já estou conferindo aqui do meu lado.", sent_at: "2026-12-21T14:04:30Z" }];
    expect(pagamentoDaEquipeSemAviso(nicinha, falas, new Date("2026-12-21T15:30:00Z"))).toEqual(nicinha);
    expect(pagamentoDaEquipeSemAviso(nicinha, falas, new Date("2026-12-21T17:28:00Z"))).toBeNull();
  });
  it("sem pagamento, sem bloco", () => {
    expect(pagamentoDaEquipeSemAviso(null, [], agora)).toBeNull();
    expect(blocoDoPagamentoDaEquipe(null)).toBe("");
  });
});

describe("a primeira mensagem do turno com pagamento da equipe diz que caiu (Elaine, 14/12/2026)", () => {
  it("recusa a despedida e o 'ainda não apareceu' que saíram quatro vezes", () => {
    expect(recusaSemAvisoDoPagamento(elaine, "Até segunda, Elaine 🤍", 0)).toMatch(/JÁ CAIU[\s\S]*R\$\s?100,00[\s\S]*primeira etapa/);
    expect(recusaSemAvisoDoPagamento(elaine, "Aqui a confirmação ainda não apareceu pra mim, viu?", 0)).not.toBeNull();
  });
  it("deixa sair quando anuncia, e não cobra dos balões seguintes", () => {
    expect(recusaSemAvisoDoPagamento(elaine, "Elaine, o seu Pix de R$ 100 caiu certinho aqui 🤍", 0)).toBeNull();
    expect(recusaSemAvisoDoPagamento(elaine, "Pra hoje você vai precisar de uma vela branca.", 1)).toBeNull();
  });
  it("sem pagamento da equipe no turno, nada muda", () => {
    expect(recusaSemAvisoDoPagamento(null, "Até segunda", 0)).toBeNull();
  });
});
