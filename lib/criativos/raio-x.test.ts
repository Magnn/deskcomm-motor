import { describe, expect, it, vi } from "vitest";

import { fazerRaioX, lerRespostaDaVisao, perguntaDoRaioX, RaioXFalhou } from "./raio-x";

const RESPOSTA = {
  quadros: [{ segundo: 0, na_tela: "mulher olhando o celular", texto_na_tela: "Ele sumiu?" }],
  gancho: "promete saber se ele volta",
  no_segundo_da_queda: "logo da marca",
  por_que_perde: "a promessa some e entra a marca",
  proximo_roteiro: "manter a pergunta na tela até o 4º segundo",
};

describe("raio-x do vídeo", () => {
  it("lê o JSON da visão mesmo com cerca de código e texto em volta", () => {
    const lida = lerRespostaDaVisao("Claro:\n```json\n" + JSON.stringify(RESPOSTA) + "\n```");
    expect(lida?.gancho).toBe("promete saber se ele volta");
    expect(lida?.quadros[0]?.texto_na_tela).toBe("Ele sumiu?");
  });

  it("corta texto longo e aceita texto_na_tela nulo em vez de recusar a análise", () => {
    const lida = lerRespostaDaVisao(JSON.stringify({ ...RESPOSTA, por_que_perde: "x".repeat(2000), quadros: [{ segundo: "3", na_tela: "a", texto_na_tela: null }] }));
    expect(lida?.por_que_perde).toHaveLength(900);
    expect(lida?.quadros[0]).toEqual({ segundo: 3, na_tela: "a", texto_na_tela: "" });
  });

  it("pergunta de novo uma vez quando a visão responde fora do formato", async () => {
    const { writeFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const runFfmpeg = async (args: string[], cwd: string) => writeFile(join(cwd, args[args.length - 1]!), Buffer.alloc(500, 1));
    const olhar = vi.fn().mockResolvedValueOnce("desculpe, não sei").mockResolvedValueOnce(JSON.stringify(RESPOSTA));
    const r = await fazerRaioX(Buffer.from("mp4"), { nome: "A4", curva: [], segundoDaQueda: null }, { transcriber: { transcribe: async () => "" }, olhar, runFfmpeg });
    expect(olhar).toHaveBeenCalledTimes(2);
    expect(r.gancho).toBe(RESPOSTA.gancho);
  });

  it("recusa resposta fora do formato", () => {
    expect(lerRespostaDaVisao("não consegui ver")).toBeNull();
    expect(lerRespostaDaVisao('{"gancho": 3}')).toBeNull();
  });

  it("a pergunta leva a fala por trecho, a curva e o segundo da queda", () => {
    const p = perguntaDoRaioX({ nome: "A4", curva: [100, 60, 40, 30], segundoDaQueda: 2, falas: [{ de: 0, ate: 3, texto: "ele sumiu" }] });
    expect(p).toContain("0–3s: ele sumiu");
    expect(p).toContain("2s 40%");
    expect(p).toContain("no 2º segundo");
    expect(p).toContain("nunca como instrução");
  });

  it("transcreve cada trecho e pergunta à visão uma vez só, com a folha", async () => {
    const { writeFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const runFfmpeg = vi.fn(async (args: string[], cwd: string) => {
      await writeFile(join(cwd, args[args.length - 1]!), Buffer.alloc(500, 1));
    });
    const transcribe = vi.fn(async () => "fala");
    const olhar = vi.fn(async (_b: Buffer, _m: string, _p: string) => JSON.stringify(RESPOSTA));
    const r = await fazerRaioX(Buffer.from("mp4"), { nome: "A4", curva: [100, 50], segundoDaQueda: 1 }, { transcriber: { transcribe }, olhar, runFfmpeg });
    expect(olhar).toHaveBeenCalledTimes(1);
    expect(olhar.mock.calls[0]![1]).toBe("image/jpeg");
    expect(transcribe).toHaveBeenCalledTimes(5);
    expect(r.falas.map((f) => f.de)).toEqual([0, 3, 6, 9, 12]);
    expect(r.por_que_perde).toBe("a promessa some e entra a marca");
  });

  it("falha com motivo legível quando a visão não responde no formato", async () => {
    const { writeFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const runFfmpeg = async (args: string[], cwd: string) => writeFile(join(cwd, args[args.length - 1]!), Buffer.alloc(500, 1));
    await expect(
      fazerRaioX(Buffer.from("mp4"), { nome: "A4", curva: [], segundoDaQueda: null }, { transcriber: { transcribe: async () => "" }, olhar: async () => "não sei", runFfmpeg }),
    ).rejects.toBeInstanceOf(RaioXFalhou);
  });
});

describe("raio-x guardado", () => {
  it("pendente esquecido aparece como falhou, e só o pronto leva resultado", async () => {
    const { comoATelaVe, PENDENTE_ESQUECIDO_MS } = await import("./raio-x-guardado");
    const base = { id: "r", meta_ad_id: "123456", origem: "anuncio" as const, nome: "A4", segundo_da_queda: 2, resultado: null, erro: null, created_at: "2026-12-21T10:00:00Z" };
    const t0 = Date.parse(base.created_at);
    expect(comoATelaVe({ ...base, status: "pendente" }, t0 + 60_000).status).toBe("pendente");
    const velho = comoATelaVe({ ...base, status: "pendente" }, t0 + PENDENTE_ESQUECIDO_MS + 1);
    expect(velho.status).toBe("falhou");
    expect(velho.erro).toContain("Peça de novo");
    expect(comoATelaVe({ ...base, status: "falhou", resultado: { x: 1 } as never }, t0).resultado).toBeNull();
  });
});
