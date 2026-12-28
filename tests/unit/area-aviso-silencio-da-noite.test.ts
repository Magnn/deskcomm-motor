/**
 * O SILÊNCIO DA NOITE NA RESPOSTA (22/12/2026, pedido do dono): das 22h às 8h, no relógio da empresa, a resposta da
 * guia que vai para o app não acorda quem tem o aviso no celular — e o aviso também não vira mensagem no WhatsApp no
 * lugar dele. A resposta fica no app e o aviso sai na rodada das 8h (`area-aviso-diario.test.ts`). Quem não tem o aviso
 * no celular segue o caminho de sempre.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ push: vi.fn(async () => undefined) }));

vi.mock("@/lib/notifications/vapid", () => ({
  vapidPronto: () => true,
  vapidPublica: () => "BChavePublicaDeExemplo",
  vapidSubject: async () => "mailto:suporte@exemplo.test",
}));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: h.push } }));
vi.mock("@/lib/area-do-cliente/eventos", () => ({ registrarEvento: vi.fn(async () => undefined) }));

import { avisoDaResposta } from "@/lib/area-do-cliente/canal-da-resposta";

/** O banco da resposta: a empresa, nenhuma sessão aberta, a última mensagem dela pelo canal há 10 min, e os aparelhos. */
function banco(comAparelho: boolean, agora: Date) {
  const convites: unknown[] = [];
  const org = { slug: "magno", timezone: "America/Sao_Paulo", settings: { area: { ativo: true, guia: { nome: "Cigana Esmeralda" }, avisos: { ativo: true, hora: 8 } } } };
  const admin = {
    from: (tabela: string) => {
      const filtros: Record<string, unknown> = {};
      const q: Record<string, unknown> = {};
      for (const k of ["select", "is", "order", "not", "gte", "in"]) q[k] = () => q;
      q.eq = (k: string, v: unknown) => ((filtros[k] = v), q);
      q.maybeSingle = async () => ({ data: tabela === "organizations" ? org : tabela === "contacts" ? { name: "Ana Souza", display_name: null, phone_number: "5511999990000", wa_identity: null, wa_lid: null } : null, error: null });
      q.limit = async () => {
        if (tabela === "area_avisos") return { data: comAparelho ? [{ id: "a1", endpoint: "https://push/1", p256dh: "p", auth: "a" }] : [], error: null };
        if (tabela === "messages" && filtros.direction === "inbound") return { data: [{ created_at: new Date(agora.getTime() - 10 * 60_000).toISOString(), metadata: null }], error: null };
        return { data: [], error: null };
      };
      q.insert = async (linha: unknown) => (convites.push(linha), { error: null });
      return q;
    },
  };
  return { admin: admin as never, convites };
}

const responder = (admin: never) =>
  avisoDaResposta(admin, { organizationId: "org-1", conversationId: "conv-1", contactId: "c1", provider: "meta_cloud", origem: "https://app.exemplo.test" });

beforeEach(() => h.push.mockClear());
afterEach(() => vi.useRealTimers());

describe("o silêncio da noite na resposta", () => {
  it("⭐ às 3h, quem tem o aviso no celular não recebe nada agora: nem o aviso, nem o WhatsApp no lugar", async () => {
    const as3 = new Date("2026-10-19T06:00:00Z");
    vi.useFakeTimers({ now: as3, toFake: ["Date"] });
    const b = banco(true, as3);
    expect(await responder(b.admin)).toBeNull();
    expect(h.push).not.toHaveBeenCalled();
    expect(b.convites).toEqual([]);
  });

  it("às 3h, quem não tem o aviso no celular segue o caminho de sempre (o aviso pelo canal)", async () => {
    const as3 = new Date("2026-10-19T06:00:00Z");
    vi.useFakeTimers({ now: as3, toFake: ["Date"] });
    const b = banco(false, as3);
    expect(await responder(b.admin)).toMatch(/^Ana, Cigana Esmeralda te respondeu na sua área/);
    expect(b.convites).toHaveLength(1);
  });

  it("às 15h, quem tem o aviso recebe a notificação na hora, e o WhatsApp fica de fora", async () => {
    const as15 = new Date("2026-10-19T18:00:00Z");
    vi.useFakeTimers({ now: as15, toFake: ["Date"] });
    const b = banco(true, as15);
    expect(await responder(b.admin)).toBeNull();
    expect(h.push).toHaveBeenCalledTimes(1);
    expect(JSON.parse((h.push.mock.calls[0] as unknown[])[1] as string)).toMatchObject({ body: "Cigana Esmeralda te respondeu.", tag: "area-conversa" });
    expect(b.convites).toEqual([]);
  });
});
