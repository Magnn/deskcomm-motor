import { describe, expect, it, vi } from "vitest";

// A agenda não entra aqui; isolada para o teste medir só a paginação.
vi.mock("@/lib/agenda/protecao-followup", () => ({ CONTATOS_POR_PEDIDO: 100, protecaoAgendaSupabase: async () => new Map() }));

import { lerTodasAsLinhas } from "@/lib/leads/risk-seed";

/** Servidor que corta cada resposta em `teto` linhas, como o `db-max-rows` do PostgREST. */
function servidorComTeto(ids: string[], teto: number) {
  let chamadas = 0;
  const pagina = async (depoisDe: string | null) => {
    chamadas += 1;
    const resto = ids.filter((id) => depoisDe === null || id > depoisDe).sort();
    return { data: resto.slice(0, teto).map((id) => ({ id })), error: null };
  };
  return { pagina, chamadas: () => chamadas };
}

const ids = Array.from({ length: 2345 }, (_, i) => `lead-${String(i).padStart(5, "0")}`);

describe("lerTodasAsLinhas", () => {
  it("atravessa o corte do servidor e traz todas as linhas, sem repetir", async () => {
    const s = servidorComTeto(ids, 1000);
    const linhas = await lerTodasAsLinhas(s.pagina, (l) => l.id, "teste");
    expect(linhas).toHaveLength(2345);
    expect(new Set(linhas.map((l) => l.id)).size).toBe(2345);
    expect(s.chamadas()).toBe(4); // 1000 + 1000 + 345 + a página vazia que prova o fim
  });

  it("não para numa página curta: o corte pode ser menor que o pedido", async () => {
    const linhas = await lerTodasAsLinhas(servidorComTeto(ids, 7).pagina, (l) => l.id, "teste");
    expect(linhas).toHaveLength(2345);
  });

  it("erro do servidor vira exceção com o rótulo", async () => {
    await expect(
      lerTodasAsLinhas(async () => ({ data: null, error: { message: "caiu" } }), () => "", "observador"),
    ).rejects.toThrow("observador: caiu");
  });

  it("página que não avança é erro, não laço infinito", async () => {
    const sempreIgual = async () => ({ data: [{ id: "a" }], error: null });
    await expect(lerTodasAsLinhas(sempreIgual, (l) => l.id, "x")).rejects.toThrow("página não avançou");
  });
});
