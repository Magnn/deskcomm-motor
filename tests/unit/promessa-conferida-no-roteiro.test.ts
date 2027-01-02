/**
 * A trava de promessa barrava o que o próprio roteiro manda dizer. Com o roteiro em mãos, a segunda leitura libera o
 * autorizado e mantém a recusa no resto — inclusive quando a conferência falha ou volta ilegível.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const runModelCall = vi.hoisted(() => vi.fn());
vi.mock("@/lib/agent-engine/edge/llm/run-model-call", () => ({ runModelCall }));

import { classifyPromise } from "@/lib/agent-engine/guardrails/promise/semantic";

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const responde = (text: string) => ({ result: { text } });
const DESCONFIA = responde('{"isPromise": true, "suspectPhrase": "é um presente meu"}');
const lista = (...c: Array<[string, string, boolean]>) =>
  responde(JSON.stringify({ compromissos: c.map(([trecho, depende, autorizado]) => ({ trecho, depende, autorizado })) }));
const roda = (roteiro?: string) =>
  classifyPromise({} as never, {} as never, { tenantId: "org" }, { candidate: "A leitura é um presente meu.", roteiro }, { log: log as never });

beforeEach(() => runModelCall.mockReset());

describe("promessa conferida no roteiro", () => {
  it("sem desconfiança, não gasta a segunda chamada", async () => {
    runModelCall.mockResolvedValueOnce(responde('{"isPromise": false, "suspectPhrase": null}'));
    expect(await roda("ROTEIRO")).toEqual({ isPromise: false, suspectPhrase: null });
    expect(runModelCall).toHaveBeenCalledTimes(1);
  });

  it("sem roteiro, a recusa continua como antes", async () => {
    runModelCall.mockResolvedValueOnce(DESCONFIA);
    expect((await roda()).isPromise).toBe(true);
    expect(runModelCall).toHaveBeenCalledTimes(1);
  });

  it("o que o roteiro autoriza passa, e o roteiro vai no system (cache)", async () => {
    runModelCall.mockResolvedValueOnce(DESCONFIA).mockResolvedValueOnce(lista(["é um presente meu", "vendedor", true]));
    expect(await roda("ROTEIRO DO DONO")).toEqual({ isPromise: false, suspectPhrase: null });
    expect(runModelCall.mock.calls[1]![2].system).toContain("ROTEIRO DO DONO");
  });

  it("desconfiança sem compromisso nenhum (preço, desejo da cliente) é liberada", async () => {
    runModelCall.mockResolvedValueOnce(DESCONFIA).mockResolvedValueOnce(lista());
    expect((await roda("ROTEIRO")).isPromise).toBe(false);
  });

  it("o que o roteiro não autoriza segue barrado, com a frase certa", async () => {
    runModelCall.mockResolvedValueOnce(DESCONFIA).mockResolvedValueOnce(lista(["hoje mesmo", "vendedor", true], ["devolvo metade", "vendedor", false]));
    expect(await roda("ROTEIRO")).toEqual({ isPromise: true, suspectPhrase: "devolvo metade" });
  });

  it.each(["terceiro", "resultado", "outro"])("promessa que depende de %s é barrada mesmo marcada como autorizada", async (depende) => {
    runModelCall.mockResolvedValueOnce(DESCONFIA).mockResolvedValueOnce(lista(["ele volta em três noites", depende, true]));
    expect(await roda("ROTEIRO")).toEqual({ isPromise: true, suspectPhrase: "ele volta em três noites" });
  });

  it.each(["não sei", "{}", '{"compromissos": "nenhum"}', '{"compromissos": [{"depende": "vendedor", "autorizado": true}]}', "{quebrado}"])("resposta ilegível (%s) mantém a recusa", async (t) => {
    runModelCall.mockResolvedValueOnce(DESCONFIA).mockResolvedValueOnce(responde(t));
    expect(await roda("ROTEIRO")).toEqual({ isPromise: true, suspectPhrase: "é um presente meu" });
  });

  it("provedor fora do ar mantém a recusa", async () => {
    runModelCall.mockResolvedValueOnce(DESCONFIA).mockRejectedValueOnce(new Error("timeout"));
    expect((await roda("ROTEIRO")).isPromise).toBe(true);
  });
});
