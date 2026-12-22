import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sessaoDoCookie, type OrgDaArea } from "./sessao";
import { VALIDADE_DA_SESSAO_DIAS } from "./vocabulario";

const TOKEN = "b".repeat(43);
const ORG = { id: "org-1", slug: "cigana-esmeralda" } as OrgDaArea;

function bancoCom(linha: Record<string, unknown>) {
  const updates: Record<string, unknown>[] = [];
  const admin = {
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: linha }) }) }) }),
      update: (u: Record<string, unknown>) => {
        updates.push(u);
        return { eq: async () => ({}) };
      },
    }),
  } as unknown as SupabaseClient;
  return { admin, updates };
}

describe("sessaoDoCookie: a sessão usada ganha validade nova", () => {
  it("visita depois de 10 min empurra o vencimento para a validade inteira a partir de agora", async () => {
    const { admin, updates } = bancoCom({
      id: "s1",
      contact_id: "c1",
      expires_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      revoked_at: null,
      last_seen_at: new Date(Date.now() - 60 * 60_000).toISOString(),
    });
    expect(await sessaoDoCookie(admin, ORG, TOKEN)).toEqual({ sessaoId: "s1", contactId: "c1" });
    expect(updates).toHaveLength(1);
    const falta = new Date(String(updates[0]?.expires_at)).getTime() - Date.now();
    expect(falta).toBeGreaterThan((VALIDADE_DA_SESSAO_DIAS - 1) * 86_400_000);
  });

  it("quem fica no chat (visto há 1 min) também renova — a rota do chat marca o visto a cada consulta", async () => {
    const { admin, updates } = bancoCom({
      id: "s1",
      contact_id: "c1",
      expires_at: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      revoked_at: null,
      last_seen_at: new Date(Date.now() - 60_000).toISOString(),
    });
    await sessaoDoCookie(admin, ORG, TOKEN);
    expect(updates[0]?.expires_at).toBeDefined();
  });

  it("renovada hoje não escreve de novo", async () => {
    const { admin, updates } = bancoCom({
      id: "s1",
      contact_id: "c1",
      expires_at: new Date(Date.now() + (VALIDADE_DA_SESSAO_DIAS - 0.5) * 86_400_000).toISOString(),
      revoked_at: null,
      last_seen_at: new Date(Date.now() - 60_000).toISOString(),
    });
    await sessaoDoCookie(admin, ORG, TOKEN);
    expect(updates).toHaveLength(0);
  });

  it("sessão vencida ou revogada não renasce", async () => {
    for (const linha of [
      { expires_at: new Date(Date.now() - 1000).toISOString(), revoked_at: null },
      { expires_at: new Date(Date.now() + 86_400_000).toISOString(), revoked_at: new Date().toISOString() },
    ]) {
      const { admin, updates } = bancoCom({ id: "s1", contact_id: "c1", last_seen_at: new Date(0).toISOString(), ...linha });
      expect(await sessaoDoCookie(admin, ORG, TOKEN)).toBeNull();
      expect(updates).toHaveLength(0);
    }
  });
});
