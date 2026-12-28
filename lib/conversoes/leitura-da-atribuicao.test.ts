/**
 * Quem veio pela página de um anúncio da Meta (origem `site` + `fbclid`) tem atribuição — medido em 20/10/2026: as
 * vendas da página de pré-venda eram puladas sem registro e o Gerenciador não marcava nenhuma.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { lerAtribuicao } from "./leitura-da-atribuicao";

function admin(linha: { phone_number: string | null; source_metadata: unknown } | null): SupabaseClient {
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    maybeSingle: async () => ({ data: linha, error: null }),
  };
  return { from: () => consulta } as unknown as SupabaseClient;
}

describe("lerAtribuicao", () => {
  it("⭐ veio da página com fbclid: é clique da Meta, com o telefone em dígitos", async () => {
    const r = await lerAtribuicao(
      admin({ phone_number: "+55 66 99939-4450", source_metadata: { origem: "site", ad_platform: "site", fbclid: "PAZXh0bgN", utm_source: "facebook" } }),
      "org",
      "contato",
    );
    expect(r).toEqual({ temAtribuicao: true, atribuicao: { plataforma: "meta_ads", cliqueDeOrigem: "PAZXh0bgN", telefone: "5566999394450", doSite: true } });
  });

  it("clique de mensageria (ctwa) continua mandando, mesmo com fbclid junto", async () => {
    const r = await lerAtribuicao(
      admin({ phone_number: "5511999990000", source_metadata: { ad_platform: "meta_ads", ad_source_id: "ctwa-1", ad_id: "1202", fbclid: "x" } }),
      "org",
      "contato",
    );
    expect(r).toMatchObject({ temAtribuicao: true, atribuicao: { cliqueDeOrigem: "ctwa-1", adId: "1202", plataforma: "meta_ads" } });
  });

  it("⭐ voltou por outro anúncio: a venda leva o clique e o anúncio MAIS RECENTES", async () => {
    const primeiro = { ad_platform: "meta_ads", ad_source_id: "ctwa-velho", ad_id: "1" };
    const ler = (ad_last: unknown) => lerAtribuicao(admin({ phone_number: "5511999990000", source_metadata: { ...primeiro, ad_last } }), "org", "contato");
    expect(await ler({ ad_platform: "meta_ads", ad_source_id: "ctwa-novo", ad_id: "2" })).toMatchObject({ atribuicao: { cliqueDeOrigem: "ctwa-novo", adId: "2" } });
    expect(await ler({ ad_platform: "meta_ads", ad_source_id: null, ad_id: "2" })).toMatchObject({ atribuicao: { cliqueDeOrigem: "ctwa-velho", adId: "1" } });
  });

  it("sem clique nenhum (contato orgânico): sem atribuição, como antes", async () => {
    const r = await lerAtribuicao(admin({ phone_number: "5511999990000", source_metadata: { origem: "site" } }), "org", "contato");
    expect(r).toEqual({ temAtribuicao: false, motivo: "sem_atribuicao" });
  });

  it("⭐ COMPRA sem clique vai ao pixel pela identidade; sem telefone, continua fora", async () => {
    const organico = admin({ phone_number: "+55 45 9993-1415", source_metadata: { notify_name: "Helena" } });
    expect(await lerAtribuicao(organico, "org", "contato", { compra: true })).toEqual({
      temAtribuicao: true,
      atribuicao: { plataforma: "meta_ads", cliqueDeOrigem: "", telefone: "554599931415", doSite: true, organica: true },
    });
    // Referral de anúncio sem `ctwa_clid` (19 de 652 contatos novos em 30/11): também é compra sem clique.
    const semClid = admin({ phone_number: "5569999997426", source_metadata: { ad_platform: "meta_ads", ad_source_id: null, ad_id: "1202" } });
    expect(await lerAtribuicao(semClid, "org", "contato", { compra: true })).toMatchObject({ temAtribuicao: true, atribuicao: { organica: true } });
    expect(await lerAtribuicao(admin({ phone_number: null, source_metadata: {} }), "org", "contato", { compra: true })).toEqual({
      temAtribuicao: false,
      motivo: "sem_atribuicao",
    });
  });
});

describe("fbclidDoFbc", () => {
  it("tira o fbclid de dentro do cookie _fbc; recusa o que não é _fbc", async () => {
    const { fbclidDoFbc } = await import("./leitura-da-atribuicao");
    expect(fbclidDoFbc("fb.1.1761060000000.IwZXh0bgNhZW0BMABkZmlk.aem_x")).toBe("IwZXh0bgNhZW0BMABkZmlk.aem_x");
    expect(fbclidDoFbc("fb.1.17")).toBeNull();
    expect(fbclidDoFbc("abc.1.2.IwZXh0bgNhZW0")).toBeNull();
    expect(fbclidDoFbc(null)).toBeNull();
  });
});
