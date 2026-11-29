/**
 * ⭐ 29/11/2026: o número de uma BM cliente envia pelo app do provedor, que só alcança o conjunto de dados da conta
 * depois da análise da Meta — a compra ia ao pixel em vez de ir por mensagem. Com o token SÓ das compras (usuário do
 * sistema da própria BM), a mensageria usa esse token; o envio de mensagens segue com o do canal.
 *
 * Sabotagem: tirar o ramo `proprio` de `lerDestinoDeMensageria` deixa o ⭐ vermelho.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const resolveMetaCreds = vi.hoisted(() => vi.fn(async () => ({ token: "token-do-canal" })));
vi.mock("@/lib/channels/meta/credentials", () => ({ resolveMetaCreds }));
vi.mock("@/lib/webhooks/secrets", () => ({ decryptWebhookSecret: vi.fn(async (_a: unknown, c: string) => (c === "cifrado" ? "token-da-bm" : null)) }));

import { lerDestinoDeMensageria, TOKEN_DAS_COMPRAS } from "@/lib/conversoes/destino-de-mensageria";

function admin(metadata: Record<string, unknown>) {
  const canal = { id: "sessao", meta_waba_id: "waba", meta_phone_number_id: "pnid", metadata };
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "not", "order"]) q[m] = () => q;
  q.limit = async () => ({ data: [{ channel_sessions: canal }] });
  q.update = () => ({ eq: () => ({ eq: async () => ({ error: null }) }) });
  return { from: () => q } as never;
}

afterEach(() => vi.clearAllMocks());

describe("token só das compras do número", () => {
  it("⭐ com o token próprio: ele vai para o conjunto e para o envio, sem tocar no token do canal", async () => {
    const rede = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "conjunto-da-bm" }] })));
    const r = await lerDestinoDeMensageria(admin({ [TOKEN_DAS_COMPRAS]: "cifrado" }), "org", "contato", rede as unknown as typeof fetch);
    expect(r).toEqual({ ok: true, destino: { contaDoWhatsApp: "waba", datasetId: "conjunto-da-bm", accessToken: "token-da-bm" } });
    expect(((rede.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>).authorization).toBe("Bearer token-da-bm");
    expect(resolveMetaCreds).not.toHaveBeenCalled();
  });

  it("sem token próprio: segue com o token do canal", async () => {
    const rede = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "c" }] })));
    const r = await lerDestinoDeMensageria(admin({}), "org", "contato", rede as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: true, destino: { accessToken: "token-do-canal" } });
  });

  it("token próprio que não decifra: cai no token do canal em vez de parar a venda", async () => {
    const rede = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "c" }] })));
    const r = await lerDestinoDeMensageria(admin({ [TOKEN_DAS_COMPRAS]: "outro" }), "org", "contato", rede as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: true, destino: { accessToken: "token-do-canal" } });
  });
});
