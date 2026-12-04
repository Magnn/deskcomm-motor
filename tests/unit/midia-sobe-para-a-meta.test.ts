/**
 * O arquivo sobe para a Meta e vai pelo `id` (04/12/2026): com `link`, a Meta às vezes nem chegava ao nosso
 * storage e o envio voltava `131053 Media upload error` (57 em 7 dias). Falhou a subida, segue pelo link.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/channels/meta/credentials", async (orig) => ({
  ...(await orig<typeof import("@/lib/channels/meta/credentials")>()),
  resolveMetaCreds: async () => ({ phoneNumberId: "123", token: "t", graphVersion: "v23.0" }),
}));

import { metaCloudAdapter } from "@/lib/channels/adapters/meta-cloud";
import type { OutboundEnvelope } from "@/lib/channels/types";

const envelope = {
  organizationId: "o", sessionRef: "123", to: "5511999990000", kind: "image",
  media: { url: "https://api.exemplo/storage/x.jpg", mime: "image/jpeg", filename: "x.jpg", caption: "a mesa" },
} as unknown as OutboundEnvelope;

const ok = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200 });

describe("mídia sobe para a Meta antes do envio", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("envia pelo id que a Meta devolveu, sem link", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/storage/")) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      if (url.endsWith("/media")) return ok({ id: "MID" });
      return ok({ messages: [{ id: "wamid.9" }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    await metaCloudAdapter.send(envelope);
    const envio = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/messages")) as unknown as [string, RequestInit];
    expect(JSON.parse(String(envio[1].body)).image).toEqual({ id: "MID", caption: "a mesa" });
  });

  it("subida recusada: segue pelo link, como antes", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/storage/")) return new Response(new Uint8Array([1]), { status: 200 });
      if (url.endsWith("/media")) return new Response(JSON.stringify({ error: { code: 100 } }), { status: 400 });
      return ok({ messages: [{ id: "wamid.9" }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    await metaCloudAdapter.send(envelope);
    const envio = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/messages")) as unknown as [string, RequestInit];
    expect(JSON.parse(String(envio[1].body)).image).toEqual({ link: "https://api.exemplo/storage/x.jpg", caption: "a mesa" });
  });
});
