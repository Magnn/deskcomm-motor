/**
 * O chat do app com cara de WhatsApp: as respostas não vistas (o número da aba), a área abrindo na Conversa
 * quando há resposta nova no app, e a velocidade do áudio.
 */
import { describe, expect, it } from "vitest";

import { abaDeAbertura } from "@/lib/area-do-cliente/abas";
import { mensagensDoChat, type LinhaDaMensagem } from "@/lib/area-do-cliente/chat";
import { naoLidasNoApp, ondePedirEmailNoChat, temConversaDeAntes } from "@/lib/area-do-cliente/nao-lidas";
import { proximaVelocidade } from "@/app/c/[org]/_chat";

const linha = (p: Partial<LinhaDaMensagem> & { id: string; created_at: string }): LinhaDaMensagem => ({
  direction: "outbound",
  type: "text",
  body: "oi",
  media_storage_path: null,
  media_derived_text: null,
  status: "delivered",
  read_at: null,
  metadata: null,
  ...p,
});

describe("respostas não vistas no app", () => {
  const msgs = mensagensDoChat([
    linha({ id: "1", created_at: "2026-12-21T10:00:00Z", metadata: { entrega: "area" } }),
    linha({ id: "2", created_at: "2026-12-21T10:01:00Z", metadata: { entrega: "area" }, read_at: "2026-12-21T10:02:00Z" }),
    linha({ id: "3", created_at: "2026-12-21T10:03:00Z" }), // saiu pelo WhatsApp
    linha({ id: "4", created_at: "2026-12-21T10:04:00Z", direction: "inbound", metadata: { origem: "area" } }),
  ]);

  it("marca noApp só na resposta entregue na área", () => {
    expect(msgs.map((m) => [m.id, m.noApp])).toEqual([["1", true], ["2", true], ["3", false], ["4", false]]);
  });

  it("conta só a resposta do app ainda não lida — a do WhatsApp ela leu lá", () => {
    expect(naoLidasNoApp(msgs)).toBe(1);
  });
});

describe("o recado da conversa de antes", () => {
  const doApp = [
    linha({ id: "a", created_at: "2026-12-22T10:00:00Z", direction: "inbound", metadata: { origem: "area" } }),
    linha({ id: "b", created_at: "2026-12-22T10:01:00Z", metadata: { entrega: "area" } }),
  ];

  it("quem só conversou pelo app não vê o recado", () => {
    const msgs = mensagensDoChat(doApp);
    expect(msgs.map((m) => m.peloApp)).toEqual([true, true]);
    expect(temConversaDeAntes(msgs)).toBe(false);
  });

  it("uma mensagem dela pelo canal acende o recado", () => {
    expect(temConversaDeAntes(mensagensDoChat([linha({ id: "c", created_at: "2026-12-01T10:00:00Z", direction: "inbound" }), ...doApp]))).toBe(true);
  });

  it("uma resposta que saiu pelo canal também", () => {
    expect(temConversaDeAntes(mensagensDoChat([linha({ id: "d", created_at: "2026-12-01T10:00:00Z" }), ...doApp]))).toBe(true);
  });

  it("chat vazio não tem recado", () => {
    expect(temConversaDeAntes([])).toBe(false);
  });
});

describe("o pedido de e-mail no chat", () => {
  it("sob a primeira resposta da guia pelo app, nunca antes", () => {
    const dela = linha({ id: "a", created_at: "2026-12-22T10:00:00Z", direction: "inbound", metadata: { origem: "area" } });
    const pelaGuiaNoApp = linha({ id: "b", created_at: "2026-12-22T10:01:00Z", metadata: { entrega: "area" } });
    const pelaGuiaNoCanal = linha({ id: "c", created_at: "2026-12-01T10:00:00Z" });
    const depois = linha({ id: "d", created_at: "2026-12-22T10:05:00Z", metadata: { entrega: "area" } });
    expect(ondePedirEmailNoChat(mensagensDoChat([dela]))).toBe(-1);
    expect(ondePedirEmailNoChat(mensagensDoChat([pelaGuiaNoCanal, dela]))).toBe(-1);
    // Fica sob a PRIMEIRA resposta pelo app; as seguintes vêm abaixo do cartão.
    expect(ondePedirEmailNoChat(mensagensDoChat([pelaGuiaNoCanal, dela, pelaGuiaNoApp, depois]))).toBe(2);
  });
});

describe("aba de abertura", () => {
  it("com resposta nova no app, abre na Conversa; sem, no Hoje", () => {
    expect(abaDeAbertura(undefined, 2)).toBe("conversa");
    expect(abaDeAbertura(undefined, 0)).toBe("hoje");
  });

  it("o endereço vence sempre, e aba inválida cai no Hoje", () => {
    expect(abaDeAbertura("explorar", 5)).toBe("explorar");
    expect(abaDeAbertura("xyz", 5)).toBe("hoje");
  });
});

describe("velocidade do áudio", () => {
  it("1× → 1,5× → 2× → 1×; valor estranho volta ao começo", () => {
    expect([1, 1.5, 2].map(proximaVelocidade)).toEqual([1.5, 2, 1]);
    expect(proximaVelocidade(3)).toBe(1);
  });
});
