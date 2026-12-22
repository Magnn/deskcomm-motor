/**
 * O CÓDIGO de 6 dígitos da área não aceita mais palpites do que o teto — nem com pedidos simultâneos.
 *
 * Antes, a rota lia `tentativas`, comparava e só depois somava: N pedidos paralelos liam o contador em 0 e todos
 * comparavam. Agora a tentativa é gasta antes de comparar, por gravação condicionada ao valor lido, e só quem a
 * gravou compara. Auditoria da área do cliente, 22/12/2026.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as Token from "@/lib/area-do-cliente/token";
import { hashDoCodigo } from "@/lib/area-do-cliente/token";
import { TENTATIVAS_DO_CODIGO } from "@/lib/area-do-cliente/vocabulario";

const CONTATO = "11111111-1111-4111-8111-111111111111";
const ORG = { id: "22222222-2222-4222-8222-222222222222", slug: "magno", config: {} };
const CERTO = "123456";

const h = vi.hoisted(() => ({
  codigo: { id: "c1", code_hash: "", tentativas: 0, expires_at: "", usado_at: null as string | null },
  comparacoes: 0,
  sessoes: 0,
}));

type Filtro = [campo: string, valor: unknown];

/** Um banco de mentira com só o que a rota usa; o `update` respeita os filtros, como o Postgres. */
function adminFalso() {
  return {
    from: (tabela: string) => {
      const filtros: Filtro[] = [];
      let mudanca: Record<string, unknown> | null = null;
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (campo: string, valor: unknown) => (filtros.push([campo, valor]), q),
        is: (campo: string, valor: unknown) => (filtros.push([campo, valor]), q),
        update: (m: Record<string, unknown>) => ((mudanca = m), q),
        maybeSingle: async () => {
          await Promise.resolve();
          if (tabela === "contacts") return { data: { id: CONTATO }, error: null };
          return { data: { ...h.codigo }, error: null };
        },
        then: (ok: (v: unknown) => unknown) => {
          // Só `update ... select` chega aqui; ele grava se TODOS os filtros batem com a linha no momento.
          const linha = h.codigo as unknown as Record<string, unknown>;
          const bate = filtros.every(([campo, valor]) => linha[campo] === valor);
          if (bate && mudanca) Object.assign(linha, mudanca);
          return Promise.resolve({ data: bate ? [{ id: h.codigo.id }] : [], error: null }).then(ok);
        },
      };
      return q;
    },
  };
}

vi.mock("@/lib/area-do-cliente/http", () => ({
  NAO_ENCONTRADA: () => new Response(null, { status: 404 }),
  dentroDoLimite: async () => true,
  contextoDaArea: async () => ({ admin: adminFalso(), org: ORG, sessao: null }),
}));
vi.mock("@/lib/area-do-cliente/eventos", () => ({ registrarEvento: async () => undefined }));
vi.mock("@/lib/area-do-cliente/sessao", () => ({
  criarSessao: async () => (h.sessoes++, { sessaoId: "s1", token: "t".repeat(43), expira: new Date(Date.now() + 3_600_000) }),
  nomeDoCookieDaArea: (slug: string) => `area_${slug}`,
  opcoesDoCookie: () => ({}),
}));
vi.mock("@/lib/area-do-cliente/token", async (importar) => {
  const real = await importar<typeof Token>();
  return {
    ...real,
    codigoConfere: (...args: Parameters<typeof real.codigoConfere>) => (h.comparacoes++, real.codigoConfere(...args)),
  };
});

const { POST } = await import("@/app/api/v1/area/publica/[org]/codigo/confirmar/route");

function pedir(codigo: string) {
  const req = new NextRequest("https://exemplo.test/api/v1/area/publica/magno/codigo/confirmar", {
    method: "POST",
    body: JSON.stringify({ email: "ela@exemplo.test", codigo }),
  });
  return POST(req, { params: Promise.resolve({ org: "magno" }) });
}

beforeEach(() => {
  h.codigo = { id: "c1", code_hash: hashDoCodigo(CERTO, CONTATO), tentativas: 0, expires_at: new Date(Date.now() + 600_000).toISOString(), usado_at: null };
  h.comparacoes = 0;
  h.sessoes = 0;
});

describe("confirmar o código da área", () => {
  it("pedidos simultâneos não comparam mais vezes do que as tentativas gastas", async () => {
    const respostas = await Promise.all(Array.from({ length: 10 }, (_, i) => pedir(String(100000 + i))));
    expect(respostas.every((r) => r.status === 422)).toBe(true);
    expect(h.comparacoes).toBe(h.codigo.tentativas);
    expect(h.comparacoes).toBeLessThanOrEqual(TENTATIVAS_DO_CODIGO);
  });

  it("esgotadas as tentativas, nem o código certo entra", async () => {
    for (let i = 0; i < TENTATIVAS_DO_CODIGO; i++) expect((await pedir("000000")).status).toBe(422);
    expect((await pedir(CERTO)).status).toBe(422);
    expect(h.sessoes).toBe(0);
  });

  it("o código certo abre a sessão e não serve uma segunda vez", async () => {
    const r = await pedir(CERTO);
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toContain("area_magno=");
    expect(h.codigo.usado_at).not.toBeNull();
    expect((await pedir(CERTO)).status).toBe(422);
    expect(h.sessoes).toBe(1);
  });
});
