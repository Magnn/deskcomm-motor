import { describe, expect, it } from "vitest";

import { parseMetaWebhook } from "@/lib/channels/meta/webhook";
import { textoDaReacao } from "@/lib/channels/meta/ingest";
import { ehConfirmacaoCurta } from "@/lib/agent-engine/agent/confirmacao-curta";

/**
 * 26/11–02/12/2026: das 98 vezes em que a pessoa terminou de falar com uma reação, 80 ficaram sem resposta. A reação
 * entrava sem o emoji e sem a mensagem marcada: a agente lia uma mensagem vazia (gastando ~150 mil tokens) e calava —
 * inclusive o 👍 em "quer que eu firme o seu nome?".
 */
function envelopeDeReacao(emoji: string) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba-1",
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "pn-1" },
              messages: [
                { id: "wamid.R", from: "5511999999999", timestamp: "1764680000", type: "reaction", reaction: { message_id: "wamid.OFERTA", emoji } },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe("reação", () => {
  it("o parser leva o emoji e a mensagem marcada", () => {
    const [ev] = parseMetaWebhook(envelopeDeReacao("👍") as never);
    expect(ev).toMatchObject({ kind: "inbound_message", type: "reaction", text: "👍", reactedToExternalId: "wamid.OFERTA", media: null });
  });

  it("vira texto que diz o emoji e a que ele respondeu", () => {
    expect(textoDaReacao("👍", "Quer que eu firme o seu nome no altar hoje?")).toBe(
      '[reação: 👍 à mensagem "Quer que eu firme o seu nome no altar hoje?"]',
    );
    expect(textoDaReacao("❤️", null)).toBe("[reação: ❤️]");
    expect(textoDaReacao("", "x")).toBe("[reação removida]");
    expect(textoDaReacao("🙏", "a".repeat(200))).toHaveLength('[reação: 🙏 à mensagem ""]'.length + 81);
  });

  it("a reação curta continua sendo confirmação (não repetir; um sim leva à cobrança)", () => {
    expect(ehConfirmacaoCurta("[reação: 👍]")).toBe(true);
    // com o trecho da mensagem marcada passa de 40 caracteres e continua sendo confirmação
    expect(ehConfirmacaoCurta(textoDaReacao("👍", "Quer que eu firme o seu nome no altar hoje, com a vela branca acesa?"))).toBe(true);
  });
});
