/**
 * O RADAR LÊ OS CONTATOS EM LOTES, E LÊ O ERRO.
 *
 * Medido na tela de produção em 09/10/2026: "0 em voo" com dezenas de retornos agendados. As três
 * leituras por contato (retornos, conversas, nomes) levavam os até 500 contatos da tela num pedido
 * só — acima do que a resposta do PostgREST comporta (ver `lib/supabase/em-lotes.ts`) — e o código
 * usava `data ?? []` sem olhar o erro: a falha virava "não tem retorno", "sem nome", "sem conversa".
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const fonte = readFileSync("lib/leads/radar-de-risco.ts", "utf8");

describe("radar de risco", () => {
  it("nenhuma leitura leva a lista inteira de contatos num pedido só", () => {
    expect(fonte).not.toContain('.in("contact_id", contactIds)');
    expect(fonte).not.toContain('.in("id", contactIds)');
    // 3 por contato + 3 no recorte do atendente (abaixo).
    expect(fonte.match(/buscaEmLotes</g)?.length).toBe(6);
  });

  it("o recorte do atendente também lê em lotes: são até 500 demandas", () => {
    // 20/12/2026: 9.318 demandas na org; SCAN_CAP=500 ids num `.in()` passam dos 16 KB do header.
    expect(fonte).not.toContain('.in("id", leadIds)');
    expect(fonte).not.toContain('.in("demanda_id", leadlessIds)');
    expect(fonte).not.toMatch(/\.in\("id", ids\)/);
  });

  it("⭐ leitura que falha derruba a rodada, em vez de virar lista vazia", () => {
    expect(fonte).toContain("followups.error ?? convs.error ?? contacts.error");
    expect(fonte).toContain("radar_leitura_indisponivel");
  });
});
