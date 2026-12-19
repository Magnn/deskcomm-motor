import { describe, expect, it } from "vitest";

import { rodarSaudeDaOperacao, type AvisoDaOperacao, type DepsDaRodada } from "./rodada";
import type { Medicao } from "./sinais";

const ORG = "org-1";
const AGORA = new Date("2026-12-17T23:45:00Z");
const IA_PAROU = "Operação: a IA parou de responder";

const medicao = (semResposta: number): Medicao => ({ conversasSemResposta: semResposta, numeros: [], clientesComChaveRecusada: 0 });

function montar(m: Medicao, avisos: AvisoDaOperacao[] = []) {
  const efeitos: string[] = [];
  const deps: DepsDaRodada = {
    organizacoes: async () => [ORG],
    medir: async () => m,
    avisos: async () => avisos,
    abrir: async (_o, a) => void efeitos.push(`abriu ${a.titulo}`),
    fechar: async (_o, id, nota) => void efeitos.push(`fechou ${id}: ${nota}`),
    avisarEquipe: async (_o, assunto) => void efeitos.push(`avisou ${assunto}`),
    clock: () => AGORA,
    log: { warn: () => {} },
  };
  return { deps, efeitos };
}

const aviso = (a: Partial<AvisoDaOperacao>): AvisoDaOperacao => ({
  id: "av-1",
  titulo: IA_PAROU,
  status: "open",
  abertoEm: new Date("2026-12-17T23:00:00Z"),
  resolvidoEm: null,
  ...a,
});

describe("rodarSaudeDaOperacao", () => {
  it("sinal novo: abre o aviso e avisa a equipe uma vez", async () => {
    const { deps, efeitos } = montar(medicao(13));
    expect(await rodarSaudeDaOperacao(deps)).toEqual({ organizacoes: 1, abertos: 1, fechados: 0 });
    expect(efeitos).toEqual([`abriu ${IA_PAROU}`, `avisou ${IA_PAROU}`]);
  });

  it("sinal que continua: não repete", async () => {
    const { deps, efeitos } = montar(medicao(40), [aviso({})]);
    await rodarSaudeDaOperacao(deps);
    expect(efeitos).toEqual([]);
  });

  it("sinal que sumiu: fecha com a duração e avisa que voltou", async () => {
    const { deps, efeitos } = montar(medicao(2), [aviso({})]);
    expect((await rodarSaudeDaOperacao(deps)).fechados).toBe(1);
    expect(efeitos).toEqual([
      "fechou av-1: Resolvido: a IA parou de responder. Voltou ao normal depois de 45 min.",
      "avisou Resolvido: a IA parou de responder. Voltou ao normal depois de 45 min.",
    ]);
  });

  it("sinal que volta menos de 1 h depois de fechar não reabre (sem piscar)", async () => {
    const fechadoHa20min = aviso({ status: "resolved", resolvidoEm: new Date(AGORA.getTime() - 20 * 60_000) });
    const { deps, efeitos } = montar(medicao(13), [fechadoHa20min]);
    await rodarSaudeDaOperacao(deps);
    expect(efeitos).toEqual([]);
  });

  it("organização que falha não derruba a rodada das outras", async () => {
    const { deps } = montar(medicao(13));
    deps.organizacoes = async () => ["quebrada", ORG];
    const medir = deps.medir;
    deps.medir = async (o) => (o === "quebrada" ? Promise.reject(new Error("timeout")) : medir(o));
    expect((await rodarSaudeDaOperacao(deps)).abertos).toBe(1);
  });
});
