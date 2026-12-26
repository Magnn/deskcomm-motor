import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/graph-version", () => ({ graphVersion: () => "v22.0" }));
vi.mock("@/lib/webhooks/secrets", () => ({ decryptWebhookSecret: async () => "TOKEN" }));

import { numerosDoPost, type PostDaConta } from "@/lib/channels/messenger/numeros";

import { fotoDosSeteDias, medirConta, precisaMedir } from "./numeros";

const agora = new Date("2026-12-25T12:00:00Z");
const haDias = (d: number) => new Date(agora.getTime() - d * 86_400_000).toISOString();
const post = (dias: number): PostDaConta => ({ id: "m", tipo: "reels", legenda: "", link: null, publicadoEm: haDias(dias), curtidas: 3, comentarios: 1 });
const medido = { views: 50, alcance: 40, curtidas: 3, comentarios: 1, salvos: 0, compartilhamentos: 0, segundos_assistidos: 4 };

function banco(guardados: unknown[] = []) {
  const gravadas: Record<string, unknown>[] = [];
  const db = {
    from: () => ({
      select: () => ({ eq: () => ({ in: async () => ({ data: guardados, error: null }) }) }),
      upsert: async (l: Record<string, unknown>[]) => (gravadas.push(...l), { error: null }),
    }),
  };
  return { db: db as never, gravadas };
}
const conta = { organizationId: "o", ref: "IG", nome: "x", tokenCifrado: "c" };
const midia = (id: string, dias: number, tipo = "REELS") => ({ id, media_product_type: tipo, timestamp: haDias(dias), like_count: 3, comments_count: 1 });

function graph(insights: () => { status: number; corpo: unknown }, midias: unknown[]) {
  const urls: string[] = [];
  const f = vi.fn(async (u: string) => {
    urls.push(u);
    if (u.includes("/insights")) {
      const r = insights();
      return new Response(JSON.stringify(r.corpo), { status: r.status });
    }
    return new Response(JSON.stringify({ data: midias }));
  });
  return { f: f as unknown as typeof fetch, urls };
}

describe("os números dos posts", () => {
  it("lê as medidas do Reels: o que a Meta não manda é null, e o tempo vem em segundos", async () => {
    const { f, urls } = graph(() => ({ status: 200, corpo: { data: [{ name: "views", values: [{ value: 120 }] }, { name: "ig_reels_avg_watch_time", values: [{ value: 4560 }] }] } }), []);
    expect(await numerosDoPost(f, post(3), "TOKEN")).toEqual({ views: 120, alcance: null, curtidas: 3, comentarios: 1, salvos: null, compartilhamentos: null, segundos_assistidos: 4.6 });
    expect(urls[0]).not.toContain("TOKEN");
  });

  it("post de foto não pede tempo assistido (a Meta recusaria o pedido inteiro)", async () => {
    const { f, urls } = graph(() => ({ status: 200, corpo: { data: [] } }), []);
    await numerosDoPost(f, { ...post(3), tipo: "feed" }, "TOKEN");
    expect(urls[0]).not.toContain("ig_reels");
  });

  it("sem permissão: guarda curtidas e comentários e avisa, sem apagar as views já conhecidas", async () => {
    const { f } = graph(() => ({ status: 400, corpo: { error: { code: 10, message: "(#10)" } } }), [midia("a", 3), midia("b", 4)]);
    const { db, gravadas } = banco([{ media_id: "a", numeros: { ...medido, curtidas: 1 }, numeros_7d: null }]);
    expect(await medirConta(db, conta, { fetch: f, agora })).toEqual({ posts: 2, semPermissao: true, recusados: 0 });
    expect(gravadas.find((g) => g.media_id === "a")!.numeros).toMatchObject({ views: 50, curtidas: 3 });
    expect(gravadas.find((g) => g.media_id === "b")!.numeros).toMatchObject({ views: null, curtidas: 3, comentarios: 1, sem_permissao: true });
  });

  it("outro erro ou resposta vazia não vira falta de permissão, e apaga o aviso antigo", async () => {
    const antes = [{ media_id: "a", numeros: { ...medido, views: null, sem_permissao: true }, numeros_7d: null }];
    for (const [resposta, recusados] of [
      [{ status: 400, corpo: { error: { code: 100, message: "(#100) metric" } } }, 1],
      [{ status: 200, corpo: { data: [] } }, 0],
    ] as const) {
      const { f } = graph(() => resposta, [midia("a", 3)]);
      const { db, gravadas } = banco(antes);
      expect(await medirConta(db, conta, { fetch: f, agora })).toEqual({ posts: 1, semPermissao: false, recusados });
      expect(gravadas[0]!.numeros).not.toHaveProperty("sem_permissao");
    }
  });

  it("Story não entra", async () => {
    const { f } = graph(() => ({ status: 200, corpo: { data: [] } }), [midia("s", 0, "STORY")]);
    const { db, gravadas } = banco();
    expect(await medirConta(db, conta, { fetch: f, agora })).toEqual({ posts: 0, semPermissao: false, recusados: 0 });
    expect(gravadas).toEqual([]);
  });

  it("mede até 30 dias; depois, só o que nunca teve número", () => {
    expect(precisaMedir(post(29), { numeros: medido, numeros_7d: null }, agora)).toBe(true);
    expect(precisaMedir(post(40), { numeros: medido, numeros_7d: null }, agora)).toBe(false);
    expect(precisaMedir(post(40), undefined, agora)).toBe(true);
  });

  it("a foto dos 7 dias é tirada uma vez, na janela, e não muda", () => {
    expect(fotoDosSeteDias(post(5), medido, undefined, agora)).toBeNull();
    expect(fotoDosSeteDias(post(7.5), medido, undefined, agora)).toEqual(medido);
    expect(fotoDosSeteDias(post(20), medido, undefined, agora)).toBeNull();
    expect(fotoDosSeteDias(post(8), medido, { numeros: medido, numeros_7d: { ...medido, views: 7 } }, agora)).toMatchObject({ views: 7 });
  });
});
