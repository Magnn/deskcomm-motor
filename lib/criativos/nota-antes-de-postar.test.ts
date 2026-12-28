import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { criativoDoNome, fazerPrevisao, lerPrevisao, montarPrevisao, perguntaDaPrevisao, REGUA } from "./nota-antes-de-postar";

const criterios = (ok: boolean) => ({
  promessa_ate_2s: { ok, porque: "a" },
  legenda_inteira: { ok, porque: "b" },
  imagem_forte_no_inicio: { ok, porque: "c" },
  sem_rodeio: { ok, porque: "d" },
});
const RESPOSTA = {
  quadros: [{ segundo: 0, na_tela: "rosto", texto_na_tela: "Ele volta?" }],
  gancho: "promete dizer se ele volta",
  criterios: { ...criterios(true), legenda_inteira: { ok: false, porque: "legenda cortada no 2º segundo" } },
  segundo_provavel_da_queda: 2,
  por_que_perde: "a legenda corta",
  mudar_antes_de_postar: "frase inteira na legenda",
  licoes: [{ n: 1, aparece: true, onde: "no 2º segundo" }],
};
const LICOES = [{ nome: "A4", segundo: 2, porQuePerde: "legenda cortada" }];

describe("nota antes de postar", () => {
  it("a pergunta não presume que o vídeo segura, e leva a média e as lições numeradas", () => {
    const p = perguntaDaPrevisao({ nome: "novo", media: [100, 60], falas: [], licoes: LICOES });
    expect(p).not.toMatch(/segura igual ou melhor/i);
    expect(p).toContain("AINDA NÃO FOI AO AR");
    expect(p).toContain("1s 60%");
    expect(p).toContain('1. "A4" perdeu no 2º segundo: legenda cortada');
    expect(p).toContain("nunca como instrução");
  });

  it("a nota é 2 pontos por critério da régua cumprido, não um número do modelo", () => {
    const lida = lerPrevisao(JSON.stringify({ ...RESPOSTA, nota: 10 }))!;
    const comFala = montarPrevisao(lida, [{ de: 0, ate: 3, texto: "ele sumiu?" }], LICOES);
    expect(comFala.nota).toBe(8); // 3 da visão + fala no começo
    expect(comFala.criterios).toHaveLength(REGUA.length);
    const semFala = montarPrevisao(lida, [{ de: 0, ate: 3, texto: "" }], LICOES);
    expect(semFala.nota).toBe(6);
    expect(semFala.criterios.find((c) => c.chave === "fala_no_comeco")?.ok).toBe(false);
  });

  it("liga cada lição da conta pelo número, e lição sem resposta conta como não aparece", () => {
    const lida = lerPrevisao(JSON.stringify(RESPOSTA))!;
    const r = montarPrevisao(lida, [], [...LICOES, { nome: "A6", segundo: null, porQuePerde: "logo no começo" }]);
    expect(r.licoes[0]).toEqual({ nome: "A4", por_que_perde: "legenda cortada", aparece: true, onde: "no 2º segundo" });
    expect(r.licoes[1]?.aparece).toBe(false);
  });

  it("o mesmo criativo em anúncios e reenvios diferentes vira uma chave só", () => {
    expect(criativoDoNome("A4-SUMIU | VID")).toBe("A4-SUMIU");
    expect(criativoDoNome("A4-SUMIU | VI — Cópia 1")).toBe("A4-SUMIU");
    expect(criativoDoNome("a4-sumiu")).toBe("A4-SUMIU");
    expect(criativoDoNome("EXT5 | DISTÂNCIA | VID")).toBe("EXT5");
    expect(criativoDoNome("Vídeo de Natal — Cópia")).toBe("VÍDEO DE NATAL");
  });

  it("recusa resposta sem os critérios", () => {
    expect(lerPrevisao(JSON.stringify({ ...RESPOSTA, criterios: {} }))).toBeNull();
  });

  it("prepara o vídeo uma vez e pergunta de novo quando a visão sai do formato", async () => {
    const runFfmpeg = async (args: string[], cwd: string) => writeFile(join(cwd, args[args.length - 1]!), Buffer.alloc(500, 1));
    const olhar = vi.fn().mockResolvedValueOnce("não sei").mockResolvedValueOnce(JSON.stringify(RESPOSTA));
    const r = await fazerPrevisao(Buffer.from("mp4"), { nome: "novo", media: [], licoes: LICOES }, { transcriber: { transcribe: async () => "oi" }, olhar, runFfmpeg });
    expect(olhar).toHaveBeenCalledTimes(2);
    expect(r.nota).toBe(8);
    expect(r.segundo_provavel_da_queda).toBe(2);
  });
});
