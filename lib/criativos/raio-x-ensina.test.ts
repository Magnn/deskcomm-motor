import { describe, expect, it } from "vitest";

import { licaoDoRaioX } from "./fontes";
import { contexto } from "./gerar";

const briefing = { produto: "Leitura de tarot", preco: "", publico: "", objetivo: "vender", quantidade: 3, dias: 30 } as unknown as Parameters<typeof contexto>[0];
const voz = { compraram: [], naoCompraram: [] };

describe("o raio-x ensina a próxima geração (21/12/2026)", () => {
  it("⭐ vira lição com o segundo da queda, o porquê e o que mudar", () => {
    const l = licaoDoRaioX({
      nome: "A1 sumiu",
      segundo_da_queda: 3,
      resultado: { por_que_perde: "O gancho só aparece no 4º segundo.", proximo_roteiro: "Abrir com a pergunta na tela no 1º segundo." },
    });
    expect(l).toBe('"A1 sumiu" (as pessoas saíam no 3º segundo) — por que perdia: O gancho só aparece no 4º segundo. — no próximo: Abrir com a pergunta na tela no 1º segundo.');
  });

  it("sem diagnóstico (resultado vazio ou estranho) não ensina nada", () => {
    expect(licaoDoRaioX({ nome: "x", segundo_da_queda: null, resultado: null })).toBeNull();
    expect(licaoDoRaioX({ nome: "x", segundo_da_queda: 2, resultado: { por_que_perde: 42 } })).toBeNull();
  });

  it("⭐ a lição entra no pedido ao modelo; sem raio-x, a seção não aparece", () => {
    const com = contexto(briefing, voz, [], [], ['"A1" — por que perdia: gancho tardio']);
    expect(com).toContain("O QUE O RAIO-X DOS VÍDEOS DESTA CONTA MOSTROU");
    expect(com).toContain("gancho tardio");
    expect(contexto(briefing, voz, [], [])).not.toContain("RAIO-X");
  });
});
