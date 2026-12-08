import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api/client", () => ({ apiClient: { get: (...a: unknown[]) => get(...a) } }));

import { ResumoDaCliente } from "./ResumoDaCliente";

function montar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ResumoDaCliente contactId="c1" />
    </QueryClientProvider>,
  );
}

describe("resumo da cliente no painel da conversa", () => {
  it("mostra temperatura, faturamento, entrada, dias de compra e a sugestão", async () => {
    get.mockResolvedValueOnce({
      data: {
        temperatura: { faixa: "quente", probabilidade: 82, motivo: "pediu a chave" },
        cliente_desde: "2026-10-01T12:00:00Z",
        faturamento_cents: 18_700,
        compras: 3,
        entrada: { produto: "Pergunta", valor_cents: 2700, em: "2026-11-02T15:00:00Z" },
        ultima: { produto: "Abertura do Coração", valor_cents: 13_000, em: "2026-11-30T23:30:00Z" },
        dias_desde_a_ultima: 6,
        dias_da_semana: [{ dia: 1, compras: 2 }],
        intervalo_medio_dias: 14,
        sugestao: { produto: "Acompanhamento do mês", preco_cents: 36_000, passo_menor: false, ja_ouviu: false },
      },
    });
    montar();
    expect(await screen.findByText("Quente")).toBeTruthy();
    expect(screen.getByTestId("resumo-temperatura").textContent).toMatch(/82°/);
    expect(screen.getByTestId("termometro").getAttribute("aria-label")).toBe("82°");
    expect(screen.getByTestId("resumo-faturamento").textContent).toMatch(/187,00.*3 compras/);
    expect(screen.getByTestId("resumo-entrada").textContent).toMatch(/Pergunta.*27,00/);
    expect(screen.getByTestId("resumo-dias").textContent).toMatch(/há 6 dias.*a cada ~14 dias/);
    expect(screen.getByTestId("resumo-sugestao").textContent).toMatch(/Acompanhamento do mês.*360,00/);
    expect(get).toHaveBeenCalledWith("/api/v1/contacts/c1/resumo-da-cliente");
  });

  it("sem compra e sem oferta: diz o porquê, sem inventar número", async () => {
    get.mockResolvedValueOnce({
      data: {
        temperatura: null, cliente_desde: "2026-12-01T12:00:00Z", faturamento_cents: 0, compras: 0, entrada: null,
        ultima: null, dias_desde_a_ultima: null, dias_da_semana: [], intervalo_medio_dias: null,
        sugestao: { produto: null, porque: "em_pausa" },
      },
    });
    montar();
    expect(await screen.findByText("Ainda sem nota")).toBeTruthy();
    expect(screen.getByTestId("resumo-entrada").textContent).toMatch(/Ainda não comprou/);
    expect(screen.getByTestId("resumo-sugestao").textContent).toMatch(/Em pausa/);
  });
});
