/**
 * HUMAN AGENT: no Messenger e no Instagram, quem ATENDE pode responder até 7 dias depois da última mensagem da
 * pessoa (com a etiqueta). A IA e as automações seguem na janela de 24h; o WhatsApp não muda.
 */
import { describe, expect, it } from "vitest";

import { estadoDaJanela } from "@/lib/channels/janela";

const agora = new Date("2026-12-15T12:00:00Z");
const ha = (h: number) => new Date(agora.getTime() - h * 3_600_000).toISOString();

describe("janela da pessoa (Human Agent)", () => {
  it("Messenger: 3 dias depois, fechada para a IA e aberta para quem atende", () => {
    expect(estadoDaJanela("meta_messenger", ha(72), agora).tipo).toBe("fechada");
    expect(estadoDaJanela("meta_messenger", ha(72), agora, "pessoa")).toEqual({ tipo: "aberta", restanteMs: 4 * 24 * 3_600_000 });
  });

  it("Messenger: passou de 7 dias, fechada até para quem atende", () => {
    expect(estadoDaJanela("meta_messenger", ha(24 * 8), agora, "pessoa")).toEqual({ tipo: "fechada", fechadaHaMs: 24 * 3_600_000 });
  });

  it("WhatsApp oficial não ganha janela de pessoa", () => {
    expect(estadoDaJanela("meta_cloud", ha(72), agora, "pessoa").tipo).toBe("fechada");
  });
});
