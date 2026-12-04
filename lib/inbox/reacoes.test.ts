import { describe, expect, it } from "vitest";
import type { Message } from "@/lib/types/messaging";
import { emojiDaReacao, separarReacoes } from "./reacoes";

const msg = (id: string, sent_at: string, extra: Partial<Message> = {}) =>
  ({ id, sent_at, type: "text", direction: "outbound", body: "oi", reply_to_message_id: null, ...extra }) as Message;
const reacao = (id: string, sent_at: string, alvo: string | null, body: string, direction: Message["direction"] = "inbound") =>
  msg(id, sent_at, { type: "reaction", reply_to_message_id: alvo, body, direction });

describe("reação pendurada no balão, como no WhatsApp", () => {
  it("lê o emoji nos formatos gravados", () => {
    expect(emojiDaReacao('[reação: 👍 à mensagem "quer que eu firme?"]')).toBe("👍");
    expect(emojiDaReacao("[reação: 🙏🏻]")).toBe("🙏🏻");
    expect(emojiDaReacao("[reação removida]")).toBeNull();
  });

  it("tira a reação do fio e pendura o emoji no balão reagido", () => {
    const { fio, reacoes } = separarReacoes([
      msg("a", "2026-12-04T10:00:00Z"),
      reacao("r", "2026-12-04T10:01:00Z", "a", '[reação: 👍 à mensagem "oi"]'),
    ]);
    expect(fio.map((m) => m.id)).toEqual(["a"]);
    expect(reacoes.get("a")).toEqual(["👍"]);
  });

  it("reagir de novo troca; desfazer apaga", () => {
    const base = [msg("a", "2026-12-04T10:00:00Z"), reacao("r1", "2026-12-04T10:01:00Z", "a", "[reação: 👍]")];
    expect(separarReacoes([...base, reacao("r2", "2026-12-04T10:02:00Z", "a", "[reação: ❤️]")]).reacoes.get("a")).toEqual(["❤️"]);
    expect(separarReacoes([...base, reacao("r2", "2026-12-04T10:02:00Z", "a", "[reação removida]")]).reacoes.has("a")).toBe(false);
  });

  it("reação a balão fora da tela continua no fio", () => {
    const { fio } = separarReacoes([reacao("r", "2026-12-04T10:01:00Z", "longe", "[reação: 👍]"), reacao("s", "2026-12-04T10:02:00Z", null, "[reação: 🎉]")]);
    expect(fio.map((m) => m.id)).toEqual(["r", "s"]);
  });
});
