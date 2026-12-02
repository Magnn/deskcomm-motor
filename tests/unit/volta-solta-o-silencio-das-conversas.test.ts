import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));

import { aplicarVolta } from "@/lib/channels/pos-entrada";

/**
 * 01/12/2026: a cliente pediu "Parar atendimento" no número da Antaneli e, dois dias depois, voltou pelo número
 * da Esmeralda pedindo a leitura. A volta soltava `contacts.force_human`, mas a conversa antiga seguia com
 * `bot_silenced_until='infinity'` — e `isLeadInHandoff` lê TODAS as conversas do contato: o turno era pulado.
 */
function adminFalso(contato: Record<string, unknown>, passagem: { motivo_codigo: string } | null) {
  const updates: { tabela: string; valores: Record<string, unknown>; filtros: [string, unknown][] }[] = [];
  const admin = {
    from(tabela: string) {
      const filtros: [string, unknown][] = [];
      let valores: Record<string, unknown> | null = null;
      const q: Record<string, unknown> = {
        select: () => q,
        order: () => q,
        limit: () => q,
        update: (v: Record<string, unknown>) => {
          valores = v;
          return q;
        },
        eq: (col: string, val: unknown) => {
          filtros.push([col, val]);
          return q;
        },
        maybeSingle: async () => ({ data: tabela === "contacts" ? contato : passagem, error: null }),
        then: (res: (v: { error: null }) => unknown) => {
          if (valores) updates.push({ tabela, valores, filtros });
          return Promise.resolve({ error: null }).then(res);
        },
      };
      return q;
    },
  };
  return { admin, updates };
}

const entrada = {
  organizationId: "org-1",
  contactId: "contato-1",
  conversationId: "conversa-nova",
  messageId: "m1",
  channelSessionId: "s1",
  texto: "Quero minha leitura grátis",
  nomeDoContato: null,
};

describe("quem saiu e voltou", () => {
  it("solta o silêncio infinito das conversas do contato, em qualquer número", async () => {
    const { admin, updates } = adminFalso(
      { is_blocked: true, blocked_reason: "stop_keyword", force_human: true },
      { motivo_codigo: "suspected_optout" },
    );
    await aplicarVolta(admin as never, entrada as never);
    const silencio = updates.find((u) => u.tabela === "conversations");
    expect(silencio?.valores).toEqual({ bot_silenced_until: null });
    expect(silencio?.filtros).toEqual([
      ["organization_id", "org-1"],
      ["contact_id", "contato-1"],
      ["bot_silenced_until", "infinity"],
    ]);
  });

  it("quem foi ao humano por outro motivo continua com o humano: o silêncio fica", async () => {
    const { admin, updates } = adminFalso(
      { is_blocked: true, blocked_reason: "stop_keyword", force_human: true },
      { motivo_codigo: "reclamacao" },
    );
    await aplicarVolta(admin as never, entrada as never);
    expect(updates.some((u) => u.tabela === "conversations")).toBe(false);
  });
});
