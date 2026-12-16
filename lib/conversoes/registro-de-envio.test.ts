import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jaFoiEnviada, mesmaVendaJaEnviada } from "./registro-de-envio";

describe("identidade de cobrança independente do negócio", () => {
  it("encontra envio de outro negócio da mesma organização, sem buscar noutra organização", async () => {
    const filtros: Record<string, unknown> = {};
    const cadeia = {
      select: () => cadeia, limit: () => cadeia,
      eq: (k: string, v: unknown) => { filtros[k] = v; return cadeia; },
      maybeSingle: async () => ({ data: filtros.organization_id === "org-a" && filtros.event_id === "avulsa:pi_1:Purchase" && !filtros.lead_id ? { status: "sent" } : null }),
    };
    const admin = { from: () => cadeia } as unknown as SupabaseClient;
    expect(await jaFoiEnviada(admin, "org-a", "novo-lead", "Purchase", "avulsa:pi_1:Purchase")).toBe(true);
    expect(filtros).toEqual({ organization_id: "org-a", event_name: "Purchase", event_id: "avulsa:pi_1:Purchase", status: "sent" });
    expect(await jaFoiEnviada(admin, "org-b", "novo-lead", "Purchase", "avulsa:pi_1:Purchase")).toBe(false);
  });

  it("falha de leitura não libera o envio como se fosse uma compra nova", async () => {
    const cadeia = {
      select: () => cadeia, eq: () => cadeia, limit: () => cadeia,
      maybeSingle: async () => ({ data: null, error: { message: "banco indisponível" } }),
    };
    await expect(jaFoiEnviada({ from: () => cadeia } as unknown as SupabaseClient, "org-a", "lead", "Purchase", "avulsa:pi_1:Purchase"))
      .rejects.toThrow("leitura do recibo de conversão falhou");
  });
});

describe("a mesma venda pelos dois caminhos (16/12/2026)", () => {
  // Livro de envios falso: cada linha é um Purchase enviado.
  const linhas = [
    { organization_id: "org", event_name: "Purchase", lead_id: "L1", value_cents: 10000, status: "sent", event_id: "avulsa:manual-x:Purchase", created_at: "2026-12-14T19:46:00Z" },
    { organization_id: "org", event_name: "Purchase", lead_id: "L2", value_cents: 2700, status: "sent", event_id: "avulsa:pix-1:Purchase", created_at: "2026-12-14T19:46:00Z" },
    { organization_id: "org", event_name: "Purchase", lead_id: "L3", value_cents: 3000, status: "sent", event_id: "L3:Purchase", created_at: "2026-12-05T17:00:00Z" },
  ];
  const banco = () => {
    const f: Array<(l: (typeof linhas)[number]) => boolean> = [];
    const cadeia = {
      select: () => cadeia, limit: () => cadeia,
      eq: (k: string, v: unknown) => { f.push((l) => (l as Record<string, unknown>)[k] === v); return cadeia; },
      gte: (k: string, v: string) => { f.push((l) => String((l as Record<string, unknown>)[k]) >= v); return cadeia; },
      like: (k: string, v: string) => { const p = v.replace("%", ""); f.push((l) => String((l as Record<string, unknown>)[k]).startsWith(p)); return cadeia; },
      maybeSingle: async () => ({ data: linhas.find((l) => f.every((t) => t(l))) ?? null, error: null }),
    };
    return { from: () => cadeia } as unknown as SupabaseClient;
  };
  const agora = new Date("2026-12-14T20:16:00Z");

  it("⭐ o negócio ganho não manda de novo a venda que já saiu como avulsa", async () => {
    expect(await mesmaVendaJaEnviada(banco(), { organizationId: "org", leadId: "L1", valorCentavos: 10000, caminho: "negocio", agora })).toBe(true);
    expect(await mesmaVendaJaEnviada(banco(), { organizationId: "org", leadId: "L1", valorCentavos: 13000, caminho: "negocio", agora })).toBe(false);
  });

  it("⭐ duas avulsas do mesmo valor (Pix diferentes) não se bloqueiam", async () => {
    expect(await mesmaVendaJaEnviada(banco(), { organizationId: "org", leadId: "L2", valorCentavos: 2700, caminho: "avulsa", agora })).toBe(false);
  });

  it("a avulsa não repete o ganho de há pouco, mas fora da janela de 24 h vai", async () => {
    const logo = new Date("2026-12-05T17:30:00Z");
    expect(await mesmaVendaJaEnviada(banco(), { organizationId: "org", leadId: "L3", valorCentavos: 3000, caminho: "avulsa", agora: logo })).toBe(true);
    expect(await mesmaVendaJaEnviada(banco(), { organizationId: "org", leadId: "L3", valorCentavos: 3000, caminho: "avulsa", agora })).toBe(false);
  });
});
