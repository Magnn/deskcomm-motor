/**
 * A CARTA LEVE E GUARDÁVEL (22/12/2026, a dieta da área no 4G fraco).
 *
 * As telas mostravam cada carta pelo link assinado do Storage, que muda a cada visita: o navegador baixava o JPEG
 * inteiro (120–180 KB) toda vez. Agora a página aponta para `/c/<área>/carta/<id>?v=<versão>`:
 *  - a versão é o eTag do arquivo, então o endereço só muda quando o baralho é trocado;
 *  - carta sem arquivo fica de fora (o cartão volta ao desenho, como antes);
 *  - a rota entrega WebP, só com a sessão da área, com teto por IP, e manda guardar de vez quando há versão.
 */
import { NextRequest } from "next/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  sessao: { contactId: "contato-1" } as { contactId: string } | null,
  dentro: true,
  arquivo: null as Buffer | null,
  baixados: [] as string[],
}));

vi.mock("@/lib/area-do-cliente/http", () => ({
  NAO_ENCONTRADA: () => new Response("não", { status: 404 }),
  dentroDoLimite: async () => h.dentro,
  contextoDaArea: async (_req: unknown, slug: string) =>
    slug === "sumiu"
      ? null
      : {
          org: { id: "org-1", slug: "magno" },
          sessao: h.sessao,
          admin: {
            storage: {
              from: () => ({
                download: async (caminho: string) => {
                  h.baixados.push(caminho);
                  return { data: h.arquivo ? new Blob([new Uint8Array(h.arquivo)]) : null };
                },
              }),
            },
          },
        },
}));

import { GET } from "@/app/c/[org]/carta/[numero]/route";
import { enderecoDaCarta, enderecosDasCartas, versoesDaListagem } from "@/lib/area-do-cliente/dados";

const pedir = (slug: string, numero: string, busca = "?v=abc123") =>
  GET(new NextRequest(`https://area.exemplo.test/c/${slug}/carta/${numero}${busca}`), { params: Promise.resolve({ org: slug, numero }) });

beforeEach(async () => {
  h.sessao = { contactId: "contato-1" };
  h.dentro = true;
  h.baixados = [];
  // Uma "carta" de verdade, maior que a largura da tela, para provar a conversão e a redução.
  h.arquivo = await sharp({ create: { width: 800, height: 1386, channels: 3, background: "#0e3a30" } }).jpeg({ quality: 95 }).toBuffer();
});

describe("a versão de cada carta e o endereço guardável", () => {
  it("lê NN.jpg da listagem, com o eTag sem aspas como versão, e ignora o que não é carta", () => {
    const versoes = versoesDaListagem([
      { name: "01.jpg", metadata: { eTag: '"9f2c1a7b33d04e1f8a"' } },
      { name: "17.jpg", updated_at: "2026-10-03T12:00:00.000Z", metadata: {} },
      { name: "mesa.jpg", metadata: { eTag: '"x"' } },
      { name: ".emptyFolderPlaceholder", metadata: null },
      { name: "22.jpg", metadata: null },
    ]);
    expect([...versoes.entries()]).toEqual([
      [1, "9f2c1a7b33d04e1f"],
      [17, "20261003T1200000"],
    ]);
  });

  it("o endereço é o caminho público da área + carta + versão; carta sem arquivo fica de fora", () => {
    expect(enderecoDaCarta("/c/cigana-esmeralda", 17, "9f2c")).toBe("/c/cigana-esmeralda/carta/17?v=9f2c");
    const versoes = new Map([[1, "aaa"], [17, "bbb"]]);
    expect(enderecosDasCartas("/c/magno", versoes, [1, 5, 17])).toEqual({ 1: "/c/magno/carta/1?v=aaa", 17: "/c/magno/carta/17?v=bbb" });
  });
});

describe("GET /c/[org]/carta/[numero]", () => {
  it("entrega a carta em WebP, na largura da tela, guardada de vez quando o endereço tem versão", async () => {
    const r = await pedir("cigana-esmeralda", "17");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/webp");
    expect(r.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    const imagem = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
    expect(imagem.format).toBe("webp");
    expect(imagem.width).toBe(500);
    expect(h.baixados).toEqual(["org-1/leitura/cartas/17.jpg"]);
  });

  it("sem versão no endereço, guarda só por uma hora", async () => {
    const r = await pedir("magno", "3", "");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, max-age=3600");
  });

  it("sem sessão da área: 401, sem tocar no Storage", async () => {
    h.sessao = null;
    const r = await pedir("magno", "17");
    expect(r.status).toBe(401);
    expect(h.baixados).toEqual([]);
  });

  it("acima do teto por IP: 429 com Retry-After, sem converter nada", async () => {
    h.dentro = false;
    const r = await pedir("magno", "17");
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("60");
    expect(h.baixados).toEqual([]);
  });

  it("id que não é número, área que não existe e carta sem arquivo: 404", async () => {
    expect((await pedir("magno", "../mesa")).status).toBe(404);
    expect((await pedir("magno", "1234")).status).toBe(404);
    expect((await pedir("sumiu", "17")).status).toBe(404);
    h.arquivo = null;
    expect((await pedir("magno", "17")).status).toBe(404);
  });
});
