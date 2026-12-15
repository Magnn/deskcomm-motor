/** A Central fecha sozinha o aviso de "ficou sem resposta" quando a conversa recebeu resposta DEPOIS dele. */
import { describe, expect, it } from "vitest";

import { avisosSuperados } from "@/lib/ai/central-superada";

describe("aviso superado", () => {
  const respostas = new Map([["ana", "2026-12-10T12:00:00Z"]]);
  it("só fecha quando a resposta veio depois do aviso", () => {
    expect(
      avisosSuperados(
        [
          { id: "antes", contatoId: "ana", criadoEm: "2026-12-09T12:00:00Z" },
          { id: "depois", contatoId: "ana", criadoEm: "2026-12-11T12:00:00Z" },
          { id: "sem-resposta", contatoId: "bia", criadoEm: "2026-12-01T12:00:00Z" },
          { id: "sem-contato", contatoId: null, criadoEm: "2026-12-01T12:00:00Z" },
        ],
        respostas,
      ),
    ).toEqual(["antes"]);
  });
});
