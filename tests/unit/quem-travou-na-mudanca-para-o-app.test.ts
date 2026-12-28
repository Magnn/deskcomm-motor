/**
 * Quem travou na mudança para o app (23/12/2026): na conversa cobrada, quem diz que não chega na resposta ou manda
 * várias mensagens pelo WhatsApp sem abrir o app recebe na hora um link novo, e a Central ganha um alerta
 * (`lib/area-do-cliente/canal-da-resposta.ts`). E o pedido do aviso no chat fica embaixo da última resposta pelo app
 * (`lib/area-do-cliente/nao-lidas.ts`).
 */
import { describe, expect, it } from "vitest";

import {
  deveInsistir,
  FRASE_DE_QUEM_TRAVOU,
  MAX_AVISOS_EM_24H,
  MENSAGENS_PARA_TRAVAR,
  textoDoAvisoDeQuemTravou,
  travouNaMudanca,
} from "@/lib/area-do-cliente/canal-da-resposta";
import { blocoDaConversaPeloApp } from "@/lib/area-do-cliente/conversa-pelo-app";
import { ondePedirAvisoNoChat } from "@/lib/area-do-cliente/nao-lidas";

describe("FRASE_DE_QUEM_TRAVOU", () => {
  // Frases medidas em produção nas primeiras horas do aviso de saída, e variações.
  it.each([
    "Não tô recebendo a sua resposta",
    "Vou bloquear",
    "Não estou conseguida entrar.",
    "Não estou conseguindo entrar no app",
    "nao consigo abrir",
    "Não estou sabendo mexer com isso não,",
    "Eu nao entendir",
    "não entendi",
    "Não entendi nada.",
    "o link não abre",
    "cadê a resposta?",
    "não chegou nada",
  ])("trava: %s", (frase) => expect(FRASE_DE_QUEM_TRAVOU.test(frase)).toBe(true));

  it.each([
    "não consigo esquecer ele",
    "Não consigo dormir pensando nisso",
    "Estou sem chão",
    "Gratidão",
    "não entendo por que ele sumiu de novo",
    "Sim, obrigada",
    "Meu WhatsApp é esse número aí mesmo",
  ])("não trava: %s", (frase) => {
    // "não entendo por que ele sumiu" fala do amor, não do app: só "não entendi/entendo" sozinho no fim conta.
    expect(FRASE_DE_QUEM_TRAVOU.test(frase)).toBe(false);
  });
});

describe("travouNaMudanca", () => {
  const avisadoEm = "2026-12-22T15:00:00Z";

  it("sem aviso anterior, não trava (o aviso de saída ainda nem saiu)", () => {
    expect(travouNaMudanca({ vistoEm: null, avisadoEm: null, textosPeloCanal: ["vou bloquear"], avisosNas24h: 0 })).toBe(false);
  });

  it("frase de trava depois do aviso: trava, mesmo tendo aberto o app (abriu e não conseguiu)", () => {
    expect(travouNaMudanca({ vistoEm: "2026-12-22T16:00:00Z", avisadoEm, textosPeloCanal: ["Não estou conseguindo entrar"], avisosNas24h: 1 })).toBe(true);
  });

  it(`${MENSAGENS_PARA_TRAVAR} mensagens pelo canal sem abrir o app: trava`, () => {
    const textos = Array.from({ length: MENSAGENS_PARA_TRAVAR }, () => "Estou sem chão");
    expect(travouNaMudanca({ vistoEm: null, avisadoEm, textosPeloCanal: textos, avisosNas24h: 1 })).toBe(true);
    expect(travouNaMudanca({ vistoEm: null, avisadoEm, textosPeloCanal: textos.slice(1), avisosNas24h: 1 })).toBe(false);
  });

  it("muitas mensagens mas abriu o app depois do aviso: não trava pela contagem", () => {
    expect(travouNaMudanca({ vistoEm: "2026-12-22T16:00:00Z", avisadoEm, textosPeloCanal: ["a", "b", "c", "d"], avisosNas24h: 1 })).toBe(false);
  });

  it(`teto de ${MAX_AVISOS_EM_24H} avisos pagos em 24 h`, () => {
    expect(travouNaMudanca({ vistoEm: null, avisadoEm, textosPeloCanal: ["vou bloquear"], avisosNas24h: MAX_AVISOS_EM_24H })).toBe(false);
  });
});

describe("textoDoAvisoDeQuemTravou", () => {
  it("leva o link e o primeiro nome, sem oferta", () => {
    const t = textoDoAvisoDeQuemTravou("Maria Aparecida", "https://x.test/c/mm/entrar/abc?para=conversa");
    expect(t.startsWith("Maria, ")).toBe(true);
    expect(t).toContain("https://x.test/c/mm/entrar/abc?para=conversa");
    expect(t).not.toMatch(/R\$|pix|equipe/i);
  });
});

describe("ondePedirAvisoNoChat", () => {
  it("quem veio do WhatsApp: embaixo da última resposta guardada no app, não acima dela", () => {
    const msgs = [
      { de: "voce" as const, peloApp: false },
      { de: "empresa" as const, peloApp: true },
      { de: "empresa" as const, peloApp: true },
    ];
    expect(ondePedirAvisoNoChat(msgs)).toBe(2);
  });

  it("esperando a resposta: embaixo da fala dela", () => {
    const msgs = [
      { de: "empresa" as const, peloApp: true },
      { de: "voce" as const, peloApp: true },
    ];
    expect(ondePedirAvisoNoChat(msgs)).toBe(1);
  });

  it("resposta antiga pelo canal não conta: fica embaixo da fala dela", () => {
    const msgs = [
      { de: "voce" as const, peloApp: false },
      { de: "empresa" as const, peloApp: false },
    ];
    expect(ondePedirAvisoNoChat(msgs)).toBe(0);
    expect(ondePedirAvisoNoChat([])).toBe(-1);
  });
});

describe("insistir no app (28/12/2026)", () => {
  const avisadoEm = "2026-12-28T12:00:00Z";
  const base = { vistoEm: null, avisadoEm, mensagensPeloCanal: 1, avisosNas24h: 1 };

  it("uma mensagem pelo canal sem abrir o app já traz o aviso de novo", () => {
    expect(deveInsistir(base)).toBe(true);
    expect(deveInsistir({ ...base, vistoEm: "2026-12-28T11:00:00Z" })).toBe(true);
  });

  it("não insiste com quem abriu o app, com quem calou, sem aviso anterior nem acima do teto do dia", () => {
    expect(deveInsistir({ ...base, vistoEm: "2026-12-28T12:05:00Z" })).toBe(false);
    expect(deveInsistir({ ...base, mensagensPeloCanal: 0 })).toBe(false);
    expect(deveInsistir({ ...base, avisadoEm: null })).toBe(false);
    expect(deveInsistir({ ...base, avisosNas24h: MAX_AVISOS_EM_24H })).toBe(false);
  });

  it("a agente sabe que a resposta fica no app e não segura ninguém no WhatsApp", () => {
    const bloco = blocoDaConversaPeloApp("so_pelo_app");
    expect(bloco).toContain("PELO APP");
    expect(bloco).toContain("Nunca diga");
    expect(blocoDaConversaPeloApp(null)).toBe("");
  });
});
