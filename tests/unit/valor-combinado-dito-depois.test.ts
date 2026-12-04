import type pg from "pg";
import { describe, expect, it, vi } from "vitest";

import { falasDesdeORetorno } from "@/lib/followup/retorno-pg";
import { valorCombinadoNaConversa } from "@/lib/preco/estado-da-negociacao";

const ESCADA = { list_price_cents: 13000, steps: [{ price_cents: 10000 }, { price_cents: 6000 }, { price_cents: 5000 }] } as never;

describe("valor combinado que o retorno não guardou (Nelson, 04/12/2026)", () => {
  it("⭐ as falas desde o retorno dão o R$ 60 combinado, mesmo com a ponta da conversa sem valor", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        { body: "Fica combinada a sexta, dia 4. O sistema te chama aqui nesse dia com a cobrança dos *R$ 60*." },
        { body: "Se quiser, abro a mesa pra uma pergunta por *R$ 27*." },
        { body: "Sobre o dinheiro, fica do jeitinho que a gente deixou: *R$ 60*, uma vez só, no dia 4." },
        { body: "Nelson, boa noite. Passando só pra manter a nossa conversa aberta até amanhã, sem falar de valor." },
        { body: null },
      ],
    });
    const falas = await falasDesdeORetorno({ query } as unknown as pg.Pool, "org", "contato");
    expect(query.mock.calls[0]![1]).toEqual(["org", "contato", 7]);
    expect(valorCombinadoNaConversa(ESCADA, falas)).toBe(6000);
  });

  it("sem retorno em vigor não há falas, e o combinado fica vazio", async () => {
    const falas = await falasDesdeORetorno({ query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as pg.Pool, "org", "c");
    expect(valorCombinadoNaConversa(ESCADA, falas)).toBeNull();
  });

  it("a última fala com degrau foi o preço cheio: não há desconto combinado", () => {
    expect(valorCombinadoNaConversa(ESCADA, [{ direction: "outbound", body: "R$ 60 hoje" }, { direction: "outbound", body: "O valor é *R$ 130*." }])).toBeNull();
  });
});
