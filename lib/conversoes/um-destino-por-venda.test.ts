/**
 * A VENDA VAI SÓ AO LUGAR EM QUE A CAMPANHA DELA APRENDE. Medido de 14 a 23/12/2026: mandada ao número e ao pixel, a
 * Meta mostrou 147 compras (81 + 66) das mesmas vendas.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const lerCredencialDeLeitura = vi.fn();
vi.mock("@/lib/plataformas-de-anuncio/credenciais-de-leitura", () => ({ lerCredencialDeLeitura: (...a: unknown[]) => lerCredencialDeLeitura(...a) }));
vi.mock("@/lib/channels/meta/credentials", () => ({ resolveMetaCreds: async () => ({ token: "tok-canal" }) }));

import { destinoDaConversaoMeta } from "./destino-de-mensageria";

const canal = { id: "s1", meta_waba_id: "waba", meta_phone_number_id: "fone", metadata: { conversions_dataset_id: "do-numero", conversions_dataset_conta: "waba" } };
const consulta: Record<string, unknown> = {};
for (const m of ["select", "eq", "not", "order"]) consulta[m] = () => consulta;
consulta.limit = async () => ({ data: [{ channel_sessions: canal }] });
const admin = { from: () => consulta } as unknown as SupabaseClient;
const daTela = { datasetId: "pixel", accessToken: "tok-pixel", testEventCode: null };

const comObjetivo = (corpo: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(corpo), { status }));
const destino = (rede: ReturnType<typeof comObjetivo>, adId?: string) =>
  destinoDaConversaoMeta(admin, "org", "contato", daTela, rede as unknown as typeof fetch, false, adId);

describe("destinoDaConversaoMeta pelo objetivo da campanha", () => {
  beforeEach(() => lerCredencialDeLeitura.mockReset().mockResolvedValue({ ok: true, credencial: { accessToken: "tok-ads" } }));

  it("⭐ campanha que aprende pelo pixel: só o pixel, sem a conta do WhatsApp", async () => {
    const rede = comObjetivo({ adset: { optimization_goal: "OFFSITE_CONVERSIONS" } });
    expect(await destino(rede, "ad-1")).toMatchObject({ ok: true, pixelDoSite: true, contaDoWhatsApp: null, credencial: { datasetId: "pixel" } });
    const [url, init] = rede.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/ad-1?");
    expect(url).not.toContain("tok-ads");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok-ads");
  });

  it("⭐ campanha que aprende pelo número: só o conjunto do número", async () => {
    const d = await destino(comObjetivo({ adset: { optimization_goal: "MESSAGING_PURCHASE_CONVERSION" } }), "ad-2");
    expect(d).toMatchObject({ ok: true, pixelDoSite: false, contaDoWhatsApp: "waba", credencial: { datasetId: "do-numero" } });
  });

  it("sem anúncio, sem conexão de leitura ou anúncio apagado: o número", async () => {
    const rede = comObjetivo({});
    expect(await destino(rede)).toMatchObject({ credencial: { datasetId: "do-numero" } });
    lerCredencialDeLeitura.mockResolvedValueOnce({ ok: false });
    expect(await destino(rede, "ad-3")).toMatchObject({ credencial: { datasetId: "do-numero" } });
    expect(rede).not.toHaveBeenCalled();
    expect(await destino(comObjetivo({ error: { code: 100 } }, 400), "ad-4")).toMatchObject({ credencial: { datasetId: "do-numero" } });
  });

  it("⭐ Meta instável ou sem cota: não escolhe destino, tenta de novo", async () => {
    const espera = { ok: false, motivo: "campanha_indisponivel", transitorio: true };
    expect(await destino(comObjetivo({}, 503), "ad-5")).toMatchObject(espera);
    expect(await destino(vi.fn(async () => Promise.reject(new Error("rede"))) as never, "ad-5")).toMatchObject(espera);
  });
});
