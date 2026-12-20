import { describe, expect, it } from "vitest";

import { lerEstadoDosPublicos, PUBLICOS_AUTOMATICOS } from "./publicos-automaticos";

describe("públicos automáticos", () => {
  it("estado ausente ou torto vira desligado, sem lançar", () => {
    const vazio = { automatico: false, ultimo_envio: null, ultimo_erro: null, enviadas: {} };
    expect(lerEstadoDosPublicos(null)).toEqual(vazio);
    expect(lerEstadoDosPublicos({ publicos_de_anuncio: { automatico: "sim", enviadas: { compradoras: "x", outra: 3 } } })).toEqual(vazio);
    expect(
      lerEstadoDosPublicos({ publicos_de_anuncio: { automatico: true, ultimo_envio: "2026-12-20T10:17:00Z", enviadas: { compradoras: 382, recompra: 95 } } }),
    ).toEqual({ automatico: true, ultimo_envio: "2026-12-20T10:17:00Z", ultimo_erro: null, enviadas: { compradoras: 382, recompra: 95 } });
  });

  it("nomes únicos (o nome é a chave na Meta) e toda lista fica na organização e fora de contato mesclado/anonimizado", () => {
    expect(new Set(PUBLICOS_AUTOMATICOS.map((p) => p.nome)).size).toBe(PUBLICOS_AUTOMATICOS.length);
    for (const p of PUBLICOS_AUTOMATICOS) {
      expect(p.sql).toContain("c.organization_id = $1");
      expect(p.sql).toContain("c.is_merged_into is null");
      expect(p.sql).toContain("c.anonymized_at is null");
    }
    expect(PUBLICOS_AUTOMATICOS.find((p) => p.chave === "sem_comprar")!.sql).toContain("is_blocked");
  });
});
