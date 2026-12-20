import { createHash } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { emailNormalizado, linhasDoPublico, NOME_DO_PUBLICO, PublicoError, substituirPublico, telefoneNormalizado } from "./publico-de-compradoras";

const h = (s: string) => createHash("sha256").update(s).digest("hex");

describe("público das compradoras", () => {
  afterEach(() => vi.restoreAllMocks());

  it("normaliza telefone com o 55 e e-mail minúsculo; nada em claro sai", () => {
    expect(telefoneNormalizado("+55 (69) 99999-0000")).toBe("5569999990000");
    expect(telefoneNormalizado("69999990000")).toBe("5569999990000");
    expect(telefoneNormalizado("123")).toBeNull();
    expect(emailNormalizado("  Ana@Mail.COM ")).toBe("ana@mail.com");
    const linhas = linhasDoPublico([
      { telefone: "5569999990000", email: "Ana@mail.com" },
      { telefone: "+55 69 99999-0000", email: "ana@mail.com" },
      { telefone: null, email: null },
      { telefone: "11988887777", email: null },
    ]);
    expect(linhas).toEqual([[h("5569999990000"), h("ana@mail.com")], [h("5511988887777"), ""]]);
    expect(JSON.stringify(linhas)).not.toContain("5569999990000");
  });

  const PUB = { nome: NOME_DO_PUBLICO, descricao: "d" };

  it("acha o público pelo nome e troca a lista; sem ele, cria; token nunca na URL", async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      const p = new URLSearchParams(String(init?.body));
      if (url.endsWith("/customaudiences") && p.get("method") === "GET") return new Response(JSON.stringify({ data: [] }));
      if (url.endsWith("/customaudiences")) return new Response(JSON.stringify({ id: "999" }));
      return new Response(JSON.stringify({ num_received: 1 }));
    });
    const r = await substituirPublico("tok", "123", PUB, [["a", ""]], f as unknown as typeof fetch);
    expect(r).toEqual({ publicoId: "999", criado: true, enviadas: 1 });
    const criacao = new URLSearchParams(String((f.mock.calls[1]![1] as RequestInit).body));
    expect(criacao.get("name")).toBe(NOME_DO_PUBLICO);
    expect(f.mock.calls.every(([u]) => !String(u).includes("tok"))).toBe(true);
    const envio = f.mock.calls[2]!;
    expect(String(envio[0])).toMatch(/\/999\/usersreplace$/);
    expect(JSON.parse(new URLSearchParams(String((envio[1] as RequestInit).body)).get("payload")!).schema).toEqual(["PHONE", "EMAIL"]);
  });

  it("troca em lotes de uma mesma sessão, o último marcado; lista vazia não envia", async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      const p = new URLSearchParams(String(init?.body));
      if (url.endsWith("/customaudiences") && p.get("method") === "GET") return new Response(JSON.stringify({ data: [{ id: "7", name: NOME_DO_PUBLICO }] }));
      return new Response(JSON.stringify({ num_received: 1 }));
    });
    const linhas = Array.from({ length: 12_000 }, (_, i) => [String(i), ""]);
    const r = await substituirPublico("tok", "act_123", PUB, linhas, f as unknown as typeof fetch);
    expect(r).toEqual({ publicoId: "7", criado: false, enviadas: 12_000 });
    const sessoes = f.mock.calls.slice(1).map(([, init]) => JSON.parse(new URLSearchParams(String((init as RequestInit).body)).get("session")!));
    expect(sessoes.map((s) => [s.batch_seq, s.last_batch_flag, s.estimated_num_total])).toEqual([[1, false, 12_000], [2, false, 12_000], [3, true, 12_000]]);
    expect(new Set(sessoes.map((s) => s.session_id)).size).toBe(1);
    expect(String(f.mock.calls[0]![0])).toContain("/act_123/customaudiences");

    f.mockClear();
    expect(await substituirPublico("tok", "123", PUB, [], f as unknown as typeof fetch)).toEqual({ publicoId: "7", criado: false, enviadas: 0 });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("conta sem os termos aceitos vira erro reconhecível", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { message: "terms not accepted", code: 200, error_subcode: 1870090 } }), { status: 400 }));
    const e = await substituirPublico("tok", "123", PUB, [["a", ""]], f as unknown as typeof fetch).catch((x) => x);
    expect(e).toBeInstanceOf(PublicoError);
    expect((e as PublicoError).faltamTermos).toBe(true);
  });
});
