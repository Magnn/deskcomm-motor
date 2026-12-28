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

describe("Pinterest e Kwai no calendário (0995)", () => {
  const PIN: ContaParaPublicar = { id: "s-pin", rede: "pinterest", ref: "meumisterio", token: "pina_x" };
  const KW: ContaParaPublicar = { id: "s-kw", rede: "kwai", ref: "@meumisterio", token: "" };
  const todas = new Map([[FB.id, FB], [PIN.id, PIN], [KW.id, KW]]);
  const foto = { tipo: "imagem" as const, url: "https://x/a.jpg" };

  it("pin sai na pasta escolhida, com título, link e texto alternativo", async () => {
    const corpos: unknown[] = [];
    const f = vi.fn(async (url: string | URL, init?: RequestInit) => {
      expect(String(url)).toBe("https://api.pinterest.com/v5/pins");
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer pina_x");
      corpos.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ id: "987" }), { status: 201 });
    }) as unknown as typeof fetch;
    const p: PublicacaoParaProcessar = {
      id: "p", formato: "post", texto: "descrição", midia: foto, contas: ["s-pin"], resultado: {},
      detalhes: { pinterest: { titulo: "Ritual", link: "https://meumisterio.com/x", alt: "vela" }, pastas: { "s-pin": "123" } },
    };
    const r = await processarPublicacao(p, todas, { fetch: f, agora, gravar: async () => {} });
    expect(r.status).toBe("publicado");
    expect(r.resultado["s-pin"]).toMatchObject({ id: "987", link: "https://www.pinterest.com/pin/987/" });
    expect(corpos[0]).toMatchObject({ board_id: "123", title: "Ritual", description: "descrição", link: "https://meumisterio.com/x", alt_text: "vela", media_source: { source_type: "image_url", url: foto.url } });
  });

  it("Kwai vira lembrete: a publicação fica `a_postar` e o cron não volta nela", async () => {
    const { f, chamadas } = fakeFetch({ "POST PAGE/videos": { id: "v1" } });
    const p: PublicacaoParaProcessar = { id: "p", formato: "post", texto: "oi", midia: { tipo: "video", url: "https://x/v.mp4" }, contas: ["s-fb", "s-kw"], resultado: {} };
    const r = await processarPublicacao(p, todas, { fetch: f, agora, gravar: async () => {} });
    expect(r.resultado["s-kw"]).toEqual({ rede: "kwai", manual: "pendente" });
    expect(r.status).toBe("a_postar");
    expect(chamadas.some((c) => c.includes("kwai"))).toBe(false);
    // Marcado "postei": as regras do cron fecham a publicação.
    expect(statusFinal(p.contas, { ...r.resultado, "s-kw": { rede: "kwai", id: "manual" } })).toBe(r.resultado["s-fb"]?.id ? "publicado" : "parcial");
  });

  it("Pinterest que pediu reconexão falha só nele, sem chamar a API", async () => {
    const f = vi.fn() as unknown as typeof fetch;
    const comErro = new Map([[PIN.id, { ...PIN, token: "", erro: "o Pinterest precisa ser reconectado" }]]);
    const p: PublicacaoParaProcessar = { id: "p", formato: "post", texto: "", midia: foto, contas: ["s-pin"], resultado: {}, detalhes: { pastas: { "s-pin": "1" } } };
    const r = await processarPublicacao(p, comErro, { fetch: f, agora, gravar: async () => {} });
    expect(r.status).toBe("falhou");
    expect(r.resultado["s-pin"]!.erro).toMatch(/reconectado/);
    expect(f).not.toHaveBeenCalled();
  });

  it("regras: pin só com foto e título; Kwai só com vídeo", () => {
    const base = { formato: "post" as const, texto: "x", redes: ["pinterest" as const] };
    expect(problemaDaPublicacao({ ...base, midia: null, pinterest: { titulo: "t", link: "", alt: "" } })).toMatch(/foto/);
    expect(problemaDaPublicacao({ ...base, midia: { tipo: "imagem", mime: "image/jpeg" }, pinterest: { titulo: " ", link: "", alt: "" } })).toMatch(/título/);
    expect(problemaDaPublicacao({ ...base, midia: { tipo: "imagem", mime: "image/jpeg" }, pinterest: { titulo: "t", link: "http://x", alt: "" } })).toMatch(/https/);
    expect(problemaDaPublicacao({ ...base, midia: { tipo: "imagem", mime: "image/jpeg" }, pinterest: { titulo: "t", link: "https://x.com", alt: "" } })).toBeNull();
    expect(problemaDaPublicacao({ formato: "post", texto: "x", redes: ["kwai"], midia: { tipo: "imagem", mime: "image/jpeg" } })).toMatch(/vídeo/);
  });
});

describe("TikTok no calendário (0996)", () => {
  const TT: ContaParaPublicar = { id: "s-tt", rede: "tiktok", ref: "open1", token: "act" };
  it("baixa o vídeo, manda para a caixa e, quando chega lá, a publicação fica `a_postar`", async () => {
    const f = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === "https://x/v.mp4") return new Response(new Uint8Array(10), { status: 200 });
      if (u.endsWith("/inbox/video/init/")) return Response.json({ data: { publish_id: "p9", upload_url: "https://up/x" }, error: { code: "ok" } });
      if (u === "https://up/x") return new Response(null, { status: 201 });
      return Response.json({ data: { status: "SEND_TO_USER_INBOX" }, error: { code: "ok" } });
    }) as unknown as typeof fetch;
    const gravar = vi.fn(async (_r: Record<string, unknown>) => {});
    const p: PublicacaoParaProcessar = { id: "p", formato: "reels", texto: "legenda", midia: { tipo: "video", url: "https://x/v.mp4" }, contas: ["s-tt"], resultado: {} };
    const r = await processarPublicacao(p, new Map([[TT.id, TT]]), { fetch: f, agora, gravar });
    expect(r.resultado["s-tt"]).toEqual({ rede: "tiktok", manual: "pendente", caixa: true });
    expect(r.status).toBe("a_postar");
    // O publish_id foi gravado antes de esperar: se o processo cair, a volta não envia de novo.
    expect(gravar.mock.calls[0]![0]).toMatchObject({ "s-tt": { container: "p9" } });
  });

  it("regras: TikTok só com vídeo e nunca Story", () => {
    expect(problemaDaPublicacao({ formato: "post", texto: "x", redes: ["tiktok"], midia: { tipo: "imagem", mime: "image/jpeg" } })).toMatch(/vídeo/);
    expect(problemaDaPublicacao({ formato: "story", texto: "", redes: ["tiktok"], midia: { tipo: "video", mime: "video/mp4" } })).not.toBeNull();
  });
});
