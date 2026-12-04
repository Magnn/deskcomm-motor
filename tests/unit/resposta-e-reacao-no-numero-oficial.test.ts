/**
 * Responder a um balão no número oficial, nos dois sentidos (04/12/2026).
 * Entrada: a cliente cita um balão → `context.id` vira `repliedToExternalId` (antes se perdia).
 * Saída: a Central cita → o envio leva `context.message_id`, e o celular dela mostra a citação.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/channels/meta/credentials", async (orig) => ({
  ...(await orig<typeof import("@/lib/channels/meta/credentials")>()),
  resolveMetaCreds: async () => ({ phoneNumberId: "123", accessToken: "t", graphVersion: "v23.0" }),
}));

import { metaCloudAdapter } from "@/lib/channels/adapters/meta-cloud";
import { parseMetaWebhook } from "@/lib/channels/meta/webhook";
import type { OutboundEnvelope } from "@/lib/channels/types";

const recebida = (mensagem: Record<string, unknown>) =>
  parseMetaWebhook({
    object: "whatsapp_business_account",
    entry: [{ id: "waba", changes: [{ field: "messages", value: {
      metadata: { phone_number_id: "123" },
      contacts: [{ wa_id: "5511999990000", profile: { name: "Ana" } }],
      messages: [{ id: "wamid.2", from: "5511999990000", timestamp: "1760000000", ...mensagem }],
    } }] }],
  } as never)[0] as { repliedToExternalId?: string | null; reactedToExternalId?: string | null };

describe("resposta a um balão no número oficial", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a cliente citou um balão: o wamid citado chega junto", () => {
    expect(recebida({ type: "text", text: { body: "sim" }, context: { from: "5511", id: "wamid.1" } }).repliedToExternalId).toBe("wamid.1");
    expect(recebida({ type: "text", text: { body: "sim" } }).repliedToExternalId).toBeUndefined();
  });

  it("reação não é resposta: o alvo vai só em reactedToExternalId", () => {
    const e = recebida({ type: "reaction", reaction: { message_id: "wamid.1", emoji: "👍" }, context: { id: "wamid.1" } });
    expect(e.reactedToExternalId).toBe("wamid.1");
    expect(e.repliedToExternalId).toBeUndefined();
  });

  it("nossa resposta citada leva context.message_id para a Meta", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.9" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const envelope = { organizationId: "o", sessionRef: "123", to: "5511999990000", body: "oi", replyToExternalId: "wamid.1" } as unknown as OutboundEnvelope;
    await metaCloudAdapter.send(envelope);
    const pedido = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(pedido.context).toEqual({ message_id: "wamid.1" });
  });
});
