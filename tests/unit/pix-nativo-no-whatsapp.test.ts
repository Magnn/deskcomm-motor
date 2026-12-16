/**
 * O PIX NATIVO (15/12/2026): no canal oficial, o balão da chave sai como cartão de pagamento (`order_details` com
 * `pix_dynamic_code`); recusado pela plataforma, a mesma cobrança sai como texto. Opção desligada = nada muda.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/channels/meta/credentials", async (orig) => ({
  ...(await orig<typeof import("@/lib/channels/meta/credentials")>()),
  resolveMetaCreds: async () => ({ phoneNumberId: "123", token: "t", graphVersion: "v23.0" }),
}));

import { pedidoDaChave } from "@/lib/agent-engine/agent/cobranca-pelo-provedor-no-envio";
import { metaCloudAdapter, statusDoPedidoPayload } from "@/lib/channels/adapters/meta-cloud";
import { canalTemPedidoPix, lerPedidoPix, lerStatusDoPedido, pedidoParaConfirmar, pedidoPixNoMetadata, tipoDoPedido, type PedidoPix } from "@/lib/channels/pedido-pix";
import type { OutboundEnvelope } from "@/lib/channels/types";

const PEDIDO: PedidoPix = {
  referencia: "abc123",
  valorCentavos: 13000,
  codigo: "00020126360014br.gov.bcb.pix0114629179560001005204000053039865406130.005802BR6304ABCD",
  titular: "ARCANUM IMPERIUM DIGITAL LTDA",
  chave: "62917956000100",
  tipoChave: "CNPJ",
  produto: "Abertura do Coração",
};
const envelope = { organizationId: "o", sessionRef: "123", to: "5511999990000", kind: "text", body: "62917956000100", pedidoPix: PEDIDO } as unknown as OutboundEnvelope;
const ok = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200 });
const corposEnviados = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)));

describe("pedido Pix — formato agnóstico", () => {
  it("vai e volta pelo metadata; fora do formato é null", () => {
    expect(lerPedidoPix({ pedido_pix: pedidoPixNoMetadata(PEDIDO) })).toEqual(PEDIDO);
    expect(lerPedidoPix({ pedido_pix: { ...pedidoPixNoMetadata(PEDIDO), codigo: "não é BR Code" } })).toBeNull();
    expect(lerPedidoPix({ pedido_pix: { ...pedidoPixNoMetadata(PEDIDO), valor_centavos: 0 } })).toBeNull();
    expect(lerPedidoPix({})).toBeNull();
  });

  it("tipo da chave no vocabulário da plataforma; só o canal oficial mostra o cartão", () => {
    expect(["Celular", "E-mail", "Aleatória", "CPF", "CNPJ"].map(tipoDoPedido)).toEqual(["PHONE", "EMAIL", "EVP", "CPF", "CNPJ"]);
    expect(canalTemPedidoPix("meta_cloud")).toBe(true);
    expect(canalTemPedidoPix("waha")).toBe(false);
  });
});

describe("pedido da chave principal", () => {
  const chave = { key: "62.917.956/0001-00", holder: "ARCANUM IMPERIUM DIGITAL LTDA", primary: true };
  const link = { url: "https://x", valorCentavos: 13000, produto: "Abertura do Coração" } as never;
  it("só com cartao_nativo ligado", () => {
    expect(pedidoDaChave(chave, link, "62917956000100", "c0nversa-1", new Date(0))).toBeNull();
    const r = pedidoDaChave({ ...chave, cartao_nativo: true }, link, "62917956000100", "c0nversa-1", new Date(0));
    expect(r?.ancora).toBe("62917956000100");
    expect(r?.pedido).toMatchObject({ valorCentavos: 13000, tipoChave: "CNPJ", titular: chave.holder, produto: "Abertura do Coração" });
    expect(r?.pedido.codigo.startsWith("000201")).toBe(true);
    expect(r?.pedido.referencia).toMatch(/^[A-Za-z0-9_-]{1,35}$/);
  });
});

describe("canal oficial", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("manda order_details com pix_dynamic_code e o texto do balão como corpo", async () => {
    const f = vi.fn(async () => ok({ messages: [{ id: "wamid.1" }] }));
    vi.stubGlobal("fetch", f);
    await metaCloudAdapter.send(envelope);
    const [enviado] = corposEnviados(f);
    expect(enviado.interactive.type).toBe("order_details");
    expect(enviado.interactive.body.text).toBe("62917956000100");
    const p = enviado.interactive.action.parameters;
    expect(p).toMatchObject({ reference_id: "abc123", payment_type: "br", currency: "BRL", total_amount: { value: 13000, offset: 100 } });
    expect(p.payment_settings[0]).toEqual({
      type: "pix_dynamic_code",
      pix_dynamic_code: { code: PEDIDO.codigo, merchant_name: PEDIDO.titular, key: PEDIDO.chave, key_type: "CNPJ" },
    });
  });

  it("cartão recusado: a mesma cobrança sai como texto", async () => {
    let n = 0;
    const f = vi.fn(async () => (n++ === 0 ? new Response(JSON.stringify({ error: { code: 131009, message: "Parameter value is not valid" } }), { status: 400 }) : ok({ messages: [{ id: "wamid.2" }] })));
    vi.stubGlobal("fetch", f);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(metaCloudAdapter.send(envelope)).resolves.toEqual({ externalId: "wamid.2" });
    const [, segundo] = corposEnviados(f);
    expect(segundo).toMatchObject({ type: "text", text: { body: "62917956000100" } });
  });
});

describe("aviso de pago", () => {
  const msg = (p: PedidoPix) => ({ metadata: { pedido_pix: pedidoPixNoMetadata(p) } });
  const outro = { ...PEDIDO, referencia: "velho1", valorCentavos: 2700 };

  it("confirma o cartão mais recente do MESMO valor, uma vez só", () => {
    const enviadas = [{ metadata: { idempotency_key: "x" } }, msg(PEDIDO), msg(outro)];
    expect(pedidoParaConfirmar(enviadas, 13000, new Set())).toBe("abc123");
    expect(pedidoParaConfirmar(enviadas, 2700, new Set())).toBe("velho1");
    expect(pedidoParaConfirmar(enviadas, 13000, new Set(["abc123"]))).toBeNull();
    // Valor diferente nunca marca outro cartão como pago.
    expect(pedidoParaConfirmar(enviadas, 6500, new Set())).toBeNull();
  });

  it("order_status com pagamento captured e pedido completed", () => {
    expect(lerStatusDoPedido({ status_do_pedido: { referencia: "abc123" } })).toEqual({ referencia: "abc123" });
    expect(lerStatusDoPedido({ status_do_pedido: { referencia: "com espaço" } })).toBeNull();
    const env = { kind: "text", body: "Pagamento recebido ✅", statusDoPedido: { referencia: "abc123" } } as unknown as OutboundEnvelope;
    expect(statusDoPedidoPayload(env, new Date("2026-12-16T00:00:00Z"))).toEqual({
      type: "interactive",
      interactive: {
        type: "order_status",
        body: { text: "Pagamento recebido ✅" },
        action: {
          name: "review_order",
          parameters: { reference_id: "abc123", order: { status: "completed" }, payment: { status: "captured", timestamp: 1797379200 } },
        },
      },
    });
    expect(statusDoPedidoPayload({ ...env, statusDoPedido: undefined } as OutboundEnvelope)).toBeNull();
  });
});
