/**
 * O chat do app com cara de WhatsApp: as respostas não vistas (o número da aba), a área abrindo na Conversa
 * quando há resposta nova no app, e a velocidade do áudio.
 */
import { describe, expect, it } from "vitest";

import { abaDeAbertura } from "@/lib/area-do-cliente/abas";
import { mensagensDoChat, type LinhaDaMensagem } from "@/lib/area-do-cliente/chat";
import { naoLidasNoApp } from "@/lib/area-do-cliente/nao-lidas";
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
