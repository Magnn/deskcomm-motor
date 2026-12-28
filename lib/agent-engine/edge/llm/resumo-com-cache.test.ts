import { readFileSync } from "node:fs";

import { tool } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { semExecutar } from "./run-model-call";

/**
 * O resumo do turno (checkpoint) é a 2ª chamada logo depois da resposta. O provedor só lê
 * do cache se o pedido começar idêntico — e as tools entram no pedido antes das mensagens.
 * Medido em 08/11: sem as tools, ~4 mil tokens por resumo pagavam preço cheio.
 */
describe("resumo do turno com o mesmo prefixo da resposta", () => {
  it("semExecutar mantém nome, descrição e esquema e tira o execute", () => {
    const tools = {
      send_message: tool({ description: "envia", inputSchema: z.object({ texto: z.string() }), execute: async () => "ok" }),
    };
    const sem = semExecutar(tools)!;
    expect(Object.keys(sem)).toEqual(["send_message"]);
    const t = sem.send_message!;
    expect(t.description).toBe("envia");
    expect(t.inputSchema).toBe(tools.send_message.inputSchema);
    expect(t.execute).toBeUndefined();
    expect(semExecutar(undefined)).toBeUndefined();
  });

  it("a chamada do checkpoint leva as tools da resposta, sem poder usá-las", () => {
    const fonte = readFileSync("lib/agent-engine/agent/inbound-turn.ts", "utf8");
    const chamada = fonte.slice(fonte.indexOf("purpose: 'checkpoint'"), fonte.indexOf("CHECKPOINT_INSTRUCTION }"));
    expect(chamada).toMatch(/\btools,/);
    expect(chamada).toContain("toolChoice: escolha");
    // 21/12/2026: com `tool_choice: none` a DeepSeek tira as tools do prompt e o cache para no system.
    // O fechamento vai primeiro pela vitrine (automático, sem execute) e só cai no 'none' se o modelo
    // devolver uma chamada de ferramenta em vez do texto.
    expect(fonte).toContain("chamarFechamento(respostaRecusada, 'vitrine')");
    expect(fonte).toMatch(/if \(!fechamentoChamouFerramenta\(tentativa\.result\)\) return tentativa;\s+runLog\.info\([^)]*\);\s+return chamarFechamento\(respostaRecusada, 'none'\);/);
  });

  it("o seam usa as tools sem execute em 'none' e 'vitrine', e só manda ao provedor 'none' ou 'auto'", () => {
    const fonte = readFileSync("lib/agent-engine/edge/llm/run-model-call.ts", "utf8");
    expect(fonte).toContain("input.toolChoice === 'none' || input.toolChoice === 'vitrine' ? semExecutar(prefix.tools)");
    expect(fonte).toContain("...(input.toolChoice === 'none' || input.toolChoice === 'auto' ? { toolChoice: input.toolChoice } : {})");
  });
});
