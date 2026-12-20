/**
 * Público de campanha numa organização GRANDE: o PostgREST corta todo SELECT em
 * 1.000 linhas sem erro, e um `.in()` com centenas de ids estoura o header.
 * O banco em memória abaixo liga os dois limites — é o que reprova a versão
 * que lia uma página só e mandava a lista inteira na URL.
 */
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { criarBancoEmMemoria } from "@/tests/helpers/banco-em-memoria";

import { FILTRO_VAZIO } from "./audiencia";
import { buscarCandidatos, contatosJaEmCampanha } from "./consulta-de-audiencia";

const ORG = "org-1";
const id = (i: number) => `c${String(i).padStart(5, "0")}`;
const contato = (i: number) => ({
  id: id(i),
  organization_id: ORG,
  name: id(i),
  display_name: null,
  phone_number: "+5511999990000",
  social_identity: null,
  email: null,
  is_blocked: false,
  is_anonymized: false,
  consent: null,
  is_merged_into: null,
  source: "site",
  created_at: `2026-10-01T00:00:00.${String(i).padStart(5, "0")}Z`,
});
const LIMITES = { tetoDaRest: 1000, maxIdsNoIn: 100 };
const agora = new Date("2026-12-19T00:00:00Z");

describe("buscarCandidatos numa organização grande", () => {
  it("limite acima de 1.000 traz o limite inteiro, não a primeira página", async () => {
    const b = criarBancoEmMemoria({ contacts: Array.from({ length: 2500 }, (_, i) => contato(i)) }, {}, LIMITES);
    const r = await buscarCandidatos(b.cliente as unknown as SupabaseClient, {
      organizationId: ORG,
      filtro: { ...FILTRO_VAZIO, origens: ["site"], limite: 2000 },
      agora,
    });
    expect(r).toHaveLength(2000);
    expect(new Set(r.map((c) => c.contactId)).size).toBe(2000);
  });

  it("exclusão de milhares de contatos não vai na URL e não conta no limite", async () => {
    const b = criarBancoEmMemoria({ contacts: Array.from({ length: 2500 }, (_, i) => contato(i)) }, {}, LIMITES);
    const excluir = Array.from({ length: 1200 }, (_, i) => id(i));
    const r = await buscarCandidatos(b.cliente as unknown as SupabaseClient, {
      organizationId: ORG,
      filtro: { ...FILTRO_VAZIO, origens: ["site"], excluir_contatos: excluir, limite: 1000 },
      agora,
    });
    expect(r).toHaveLength(1000);
    expect(r.some((c) => excluir.includes(c.contactId))).toBe(false);
  });

  it("recorte por funil com milhares de negócios alcança todos os contatos", async () => {
    const leads = Array.from({ length: 1800 }, (_, i) => ({
      id: `l${String(i).padStart(5, "0")}`,
      organization_id: ORG,
      contact_id: id(i),
      pipeline_id: "funil-1",
    }));
    const b = criarBancoEmMemoria(
      { contacts: Array.from({ length: 2500 }, (_, i) => contato(i)), crm_leads: leads },
      {},
      LIMITES,
    );
    const r = await buscarCandidatos(b.cliente as unknown as SupabaseClient, {
      organizationId: ORG,
      filtro: { ...FILTRO_VAZIO, funis: ["funil-1"], limite: 5000 },
      agora,
    });
    expect(r).toHaveLength(1800);
  });

  it("incluídos à mão em quantidade não estouram o `.in()`", async () => {
    const b = criarBancoEmMemoria({ contacts: Array.from({ length: 600 }, (_, i) => contato(i)) }, {}, LIMITES);
    const r = await buscarCandidatos(b.cliente as unknown as SupabaseClient, {
      organizationId: ORG,
      filtro: { ...FILTRO_VAZIO, incluir_contatos: Array.from({ length: 600 }, (_, i) => id(i)), limite: 600 },
      agora,
    });
    expect(r).toHaveLength(600);
  });
});

describe("contatosJaEmCampanha numa organização grande", () => {
  it("mais de mil destinatários vivos: todos contam como comprometidos", async () => {
    const b = criarBancoEmMemoria(
      {
        campaigns: [{ id: "camp-1", organization_id: ORG, status: "running" }],
        campaign_recipients: Array.from({ length: 1500 }, (_, i) => ({
          id: `r${String(i).padStart(5, "0")}`,
          organization_id: ORG,
          campaign_id: "camp-1",
          contact_id: id(i),
        })),
      },
      {},
      LIMITES,
    );
    const ja = await contatosJaEmCampanha(b.cliente as unknown as SupabaseClient, ORG);
    expect(ja.size).toBe(1500);
  });
});
