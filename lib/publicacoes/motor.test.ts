import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/graph-version", () => ({ graphVersion: () => "v23.0" }));

import { processarPublicacao, type ContaParaPublicar, type PublicacaoParaProcessar } from "./motor";
import { problemaDaPublicacao, statusFinal } from "./regras";

function fakeFetch(respostas: Record<string, unknown>) {
  const chamadas: string[] = [];
  const f = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const chave = `${init?.method ?? "GET"} ${u.replace(/^https:\/\/graph\.facebook\.com\/v23\.0\//, "").split("?")[0]}`;
    chamadas.push(chave);
    const corpo = respostas[chave] ?? { error: { message: `sem resposta para ${chave}` } };
    return new Response(JSON.stringify(corpo), { status: (corpo as { error?: unknown }).error ? 400 : 200 });
  });
  return { f: f as unknown as typeof fetch, chamadas };
}

const FB: ContaParaPublicar = { id: "s-fb", rede: "facebook", ref: "PAGE", token: "t" };
const IG: ContaParaPublicar = { id: "s-ig", rede: "instagram", ref: "IG", token: "t" };
const contas = new Map([[FB.id, FB], [IG.id, IG]]);
const agora = new Date("2026-12-08T12:00:00Z");

describe("o motor do calendário", () => {
  it("foto no Facebook e no Instagram: sai nas duas, e cada resultado é gravado", async () => {
    const { f, chamadas } = fakeFetch({
      "POST PAGE/photos": { id: "ph1", post_id: "PAGE_1" },
      "POST IG/media": { id: "c1" },
      "GET c1": { status_code: "FINISHED" },
      "POST IG/media_publish": { id: "m1" },
      "GET m1": { permalink: "https://instagram.com/p/x" },
    });
    const gravar = vi.fn(async () => {});
    const p: PublicacaoParaProcessar = { id: "p", formato: "post", texto: "oi", midia: { tipo: "imagem", url: "https://x/a.jpg" }, contas: ["s-fb", "s-ig"], resultado: {} };
    const r = await processarPublicacao(p, contas, { fetch: f, agora, gravar });
    expect(r.status).toBe("publicado");
    expect(r.resultado["s-fb"]).toMatchObject({ id: "PAGE_1" });
    expect(r.resultado["s-ig"]).toMatchObject({ id: "m1", link: "https://instagram.com/p/x" });
    expect(chamadas).toContain("POST IG/media_publish");
    expect(gravar).toHaveBeenCalled();
  });

  it("vídeo do Instagram em processamento fica para o próximo passo, sem criar outro contêiner", async () => {
    const { f, chamadas } = fakeFetch({ "POST IG/media": { id: "c2" }, "GET c2": { status_code: "IN_PROGRESS" } });
    const p: PublicacaoParaProcessar = { id: "p", formato: "reels", texto: "", midia: { tipo: "video", url: "https://x/v.mp4" }, contas: ["s-ig"], resultado: {} };
    const r1 = await processarPublicacao(p, contas, { fetch: f, agora, gravar: async () => {} });
    expect(r1.status).toBe("processando");
    expect(r1.resultado["s-ig"]!.container).toBe("c2");
    const r2 = await processarPublicacao({ ...p, resultado: r1.resultado }, contas, { fetch: f, agora, gravar: async () => {} });
    expect(r2.status).toBe("processando");
    expect(chamadas.filter((c) => c === "POST IG/media")).toHaveLength(1);
  });

  it("conta já publicada não sai de novo; erro de uma não derruba a outra", async () => {
    const { f, chamadas } = fakeFetch({});
    const p: PublicacaoParaProcessar = {
      id: "p", formato: "post", texto: "oi", midia: null, contas: ["s-fb", "s-x"],
      resultado: { "s-fb": { rede: "facebook", id: "PAGE_9" } },
    };
    const r = await processarPublicacao(p, contas, { fetch: f, agora, gravar: async () => {} });
    expect(chamadas).toHaveLength(0);
    expect(r.resultado["s-x"]!.erro).toMatch(/desconectada/);
    expect(r.status).toBe("parcial");
  });

  it("a mensagem da Meta vira o erro da conta", async () => {
    const { f } = fakeFetch({ "POST PAGE/feed": { error: { message: "(#200) requires pages_manage_posts" } } });
    const p: PublicacaoParaProcessar = { id: "p", formato: "post", texto: "oi", midia: null, contas: ["s-fb"], resultado: {} };
    const r = await processarPublicacao(p, contas, { fetch: f, agora, gravar: async () => {} });
    expect(r.status).toBe("falhou");
    expect(r.resultado["s-fb"]!.erro).toContain("pages_manage_posts");
  });
});

describe("o que cada rede aceita", () => {
  it("recusa o que a Meta recusaria", () => {
    expect(problemaDaPublicacao({ formato: "post", texto: "oi", midia: null, redes: ["instagram"] })).toMatch(/só texto/);
    expect(problemaDaPublicacao({ formato: "reels", texto: "", midia: { tipo: "imagem", mime: "image/jpeg" }, redes: ["facebook"] })).toMatch(/vídeo/);
    expect(problemaDaPublicacao({ formato: "post", texto: "", midia: { tipo: "imagem", mime: "image/png" }, redes: ["instagram"] })).toMatch(/JPG/);
    expect(problemaDaPublicacao({ formato: "story", texto: "", midia: null, redes: ["facebook"] })).toMatch(/Story/);
    expect(problemaDaPublicacao({ formato: "post", texto: "oi", midia: null, redes: ["facebook"] })).toBeNull();
  });

  it("status final", () => {
    expect(statusFinal(["a"], { a: { rede: "facebook", container: "c" } })).toBe("processando");
    expect(statusFinal(["a", "b"], { a: { rede: "facebook", id: "1" }, b: { rede: "instagram", erro: "x" } })).toBe("parcial");
  });
});
