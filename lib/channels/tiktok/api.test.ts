import { describe, expect, it, vi } from "vitest";

import { enviarParaACaixa, estadoDoEnvio, lerToken, pedacosDoVideo, precisaRenovar, urlDeAutorizacao } from "./api";

const agora = new Date("2026-12-20T12:00:00Z");
const MB = 1024 * 1024;

describe("o TikTok", () => {
  it("token: validade absoluta, exige os dois tokens e o open_id", () => {
    expect(lerToken({ access_token: "act.a", refresh_token: "rft.b", open_id: "o1", expires_in: 7200, scope: "user.info.basic,video.upload" }, agora)).toEqual({
      access: "act.a", refresh: "rft.b", open_id: "o1", expira_em: "2026-12-20T14:00:00.000Z", escopos: ["user.info.basic", "video.upload"],
    });
    expect(lerToken({ access_token: "a", refresh_token: "b" }, agora)).toBeNull();
    expect(precisaRenovar("2026-12-20T13:30:00Z", agora)).toBe(false);
    expect(precisaRenovar("2026-12-20T12:30:00Z", agora)).toBe(true);
  });

  it("consentimento pede só o básico e a caixa de entrada", () => {
    const u = new URL(urlDeAutorizacao({ clientKey: "k", redirectUri: "https://acassia.tech/api/v1/tiktok/oauth/callback" }, "s"));
    expect(u.origin + u.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/");
    expect(u.searchParams.get("scope")).toBe("user.info.basic,video.upload");
    expect(u.searchParams.get("client_key")).toBe("k");
  });

  it("pedaços: até 64 MB vai inteiro; acima, pedaços de 10 MB e o último absorve a sobra", () => {
    expect(pedacosDoVideo(3 * MB)).toEqual({ tamanhoDoPedaco: 3 * MB, total: 1 });
    expect(pedacosDoVideo(64 * MB)).toEqual({ tamanhoDoPedaco: 64 * MB, total: 1 });
    expect(pedacosDoVideo(105 * MB)).toEqual({ tamanhoDoPedaco: 10 * MB, total: 10 });
  });

  it("envia o vídeo com Content-Range e devolve o publish_id; lê o estado", async () => {
    const chamadas: { url: string; init?: RequestInit }[] = [];
    const f = vi.fn(async (url: string | URL, init?: RequestInit) => {
      chamadas.push({ url: String(url), init });
      if (String(url).endsWith("/inbox/video/init/")) return Response.json({ data: { publish_id: "p1", upload_url: "https://up.tiktok/x?t=1" }, error: { code: "ok" } });
      if (String(url).startsWith("https://up.tiktok")) return new Response(null, { status: 201 });
      return Response.json({ data: { status: "SEND_TO_USER_INBOX" }, error: { code: "ok" } });
    }) as unknown as typeof fetch;
    const id = await enviarParaACaixa(f, "tok", new Uint8Array(1000), "video/mp4");
    expect(id).toBe("p1");
    expect(JSON.parse(String(chamadas[0]!.init!.body))).toEqual({ source_info: { source: "FILE_UPLOAD", video_size: 1000, chunk_size: 1000, total_chunk_count: 1 } });
    expect((chamadas[1]!.init!.headers as Record<string, string>)["Content-Range"]).toBe("bytes 0-999/1000");
    expect(await estadoDoEnvio(f, "tok", "p1")).toEqual({ estado: "na_caixa" });
  });

  it("erro com HTTP 200 (error.code) vira recusa", async () => {
    const f = vi.fn(async () => Response.json({ data: {}, error: { code: "spam_risk_too_many_pending_share", message: "muitos rascunhos" } })) as unknown as typeof fetch;
    await expect(estadoDoEnvio(f, "tok", "p1")).rejects.toThrow("muitos rascunhos");
  });
});
