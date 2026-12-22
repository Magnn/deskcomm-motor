import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { GERADOR_DE_VIDEO_URL: "https://produtor.exemplo/", GERADOR_DE_VIDEO_TOKEN: "t" } }));
vi.mock("@/lib/automation/destinos-internos-autorizados", () => ({ motivoDaRecusaDeDestino: async () => null }));

const { lerEdicaoDoGravado, pedirBilheteDoGravado, VideoIndisponivel } = await import("./video");

const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

describe("vídeo gravado pela integração", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("o bilhete vira endereço absoluto no produtor", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => resposta(201, { id: "e1", envio: "/envio/abc" })));
    expect(await pedirBilheteDoGravado({ nome: "x", cta: "", proporcao: "9:16" })).toEqual({ producao: "e1", envio: "https://produtor.exemplo/envio/abc" });
  });

  it("404 é 'o arquivo ainda não chegou', não erro", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => resposta(404, { erro: "não encontrada" })));
    expect(await lerEdicaoDoGravado("e1")).toBeNull();
  });

  it("outro erro do produtor continua erro", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => resposta(500, { erro: "caiu" })));
    await expect(lerEdicaoDoGravado("e1")).rejects.toBeInstanceOf(VideoIndisponivel);
  });

  it("pronto traz o vídeo e a capa com o endereço do produtor", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => resposta(200, { etapa: "pronto", erro: null, plano: { original: 25, duracao: 15, cortado: 10, tomadasRefeitas: 1 }, video: "/arquivos/e1/e/video.mp4", capa: null })));
    const e = await lerEdicaoDoGravado("e1");
    expect(e?.pronto).toBe(true);
    expect(e?.video).toBe("https://produtor.exemplo/arquivos/e1/e/video.mp4");
  });
});
