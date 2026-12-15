import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api/client", () => ({ apiClient: { get: (...a: unknown[]) => get(...a) } }));

import { LucroDaCliente } from "./LucroDaCliente";

function montar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LucroDaCliente contactId="c1" />
    </QueryClientProvider>,
  );
}

describe("lucro com ela, no resumo", () => {
  beforeEach(() => get.mockReset());

  it("mostra o lucro e a conta: faturado − anúncio − IA, com a estimativa do custo por lead", async () => {
    get.mockResolvedValueOnce({
      data: {
        faturamento_cents: 52_700,
        aquisicao: { anuncio_id: "1", de: "2026-12-08", ate: "2026-12-14", gasto_cents: 62_000, moeda: "BRL", leads: 50, custo_por_lead_cents: 1_240, motivo: null },
        lucro: { lucro_cents: 51_240, incompleto: false, aquisicao_cents: 1_240, ia_cents: 220 },
        cotacao: { reais: 5.5, dia: "2026-12-12" },
      },
    });
    montar();
    const bloco = await screen.findByTestId("resumo-lucro");
    expect(bloco.textContent).toMatch(/Lucro com ela.*512,40/);
    expect(bloco.textContent).toMatch(/527,00 faturado − R\$\s12,40 de anúncio − R\$\s2,20 de IA/);
    expect(screen.getByTestId("resumo-aquisicao").textContent).toMatch(/620,00 ÷ 50 leads/);
    expect(get).toHaveBeenCalledWith("/api/v1/contacts/c1/custo-e-lucro");
  });

  it("quem atende (a rota recusa): o bloco não aparece", async () => {
    get.mockRejectedValueOnce(new Error("forbidden"));
    const { container } = montar();
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe("");
  });
});
