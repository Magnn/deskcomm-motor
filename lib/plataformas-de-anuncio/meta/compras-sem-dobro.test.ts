import { afterEach, describe, expect, it, vi } from "vitest";

import { lerAnunciosComCompras } from "./insights";

/**
 * A compra que a Meta atribui a um anúncio, sem contar duas vezes. Desde a cópia da venda no pixel (#748) a mesma venda
 * chega como `onsite_conversion.purchase` (conjunto do número) E como `offsite_conversion.fb_pixel_purchase` (pixel), e
 * `omni_purchase` soma as duas. Medido em 22/12/2026 no ZAP 5617: omni 32 = 16 + 16.
 */
afterEach(() => vi.unstubAllGlobals());

describe("lerAnunciosComCompras", () => {
  it("a compra do número e a cópia no pixel contam uma vez; omni_purchase (a soma) fica fora", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      data: [{
        ad_id: "a1", spend: "451.84",
        actions: [
          { action_type: "omni_purchase", value: "32" },
          { action_type: "onsite_conversion.purchase", value: "16" },
          { action_type: "offsite_conversion.fb_pixel_purchase", value: "16" },
        ],
        action_values: [
          { action_type: "omni_purchase", value: "2636" },
          { action_type: "onsite_conversion.purchase", value: "1313" },
          { action_type: "offsite_conversion.fb_pixel_purchase", value: "1323" },
        ],
      }],
    }), { status: 200 })));
    const r = await lerAnunciosComCompras("tok", "act_1", { de: "2026-12-16", ate: "2026-12-22" });
    expect(r.ok && r.dados[0]).toMatchObject({ adId: "a1", comprasNaPlataforma: 16, receitaNaPlataformaCents: 132300 });
  });
});
