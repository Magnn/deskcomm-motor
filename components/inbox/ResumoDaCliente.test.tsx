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
    // Resposta de um servidor anterior, sem os campos novos: nada quebra, nada é inventado.
    expect(screen.queryByTestId("resumo-restante")).toBeNull();
    expect(screen.getByTestId("resumo-app").textContent).toMatch(/—/);
  });

  it("restante em destaque, uso do app e custo de IA", async () => {
    const ontem = new Date(Date.now() - 36 * 3600_000).toISOString();
    get.mockResolvedValueOnce({
      data: {
        temperatura: null, cliente_desde: "2026-12-01T12:00:00Z", faturamento_cents: 6000, compras: 1, entrada: null,
        ultima: null, dias_desde_a_ultima: 2, dias_da_semana: [], intervalo_medio_dias: null, sugestao: null,
        origem: { canal: "anuncio", rede: "Instagram", posicao: null, formato: "video", titulo: null },
        idade: 47,
        restante: { valor_cents: 7000, combinado_para: "2026-12-19T15:00:00Z" },
        app: { ultimo_acesso: ontem, estado: "revelou_sem_aviso" },
        custo_ia: { usd_cents: 41.5, chamadas: 12, sem_preco: 0 },
      },
    });
    montar();
    expect((await screen.findByTestId("resumo-restante")).textContent).toMatch(/Falta pagar.*70,00.*Combinado para/);
    expect(screen.getByTestId("resumo-app").textContent).toMatch(/Entrou há 1 dia/);
    expect(screen.getByTestId("resumo-app-estado").textContent).toBe("Revela a carta, sem aviso");
    expect(screen.getByTestId("resumo-custo-ia").textContent).toMatch(/\$0\.42.*12 respostas da IA/);
  });

  it("nunca entrou no app", async () => {
    get.mockResolvedValueOnce({
      data: {
        temperatura: null, cliente_desde: "2026-12-01T12:00:00Z", faturamento_cents: 0, compras: 0, entrada: null,
        ultima: null, dias_desde_a_ultima: null, dias_da_semana: [], intervalo_medio_dias: null, sugestao: null,
        app: { ultimo_acesso: null, estado: "convidada_nao_entrou" }, custo_ia: { usd_cents: 0, chamadas: 0, sem_preco: 0 }, restante: null,
      },
    });
    montar();
    expect((await screen.findByTestId("resumo-app")).textContent).toMatch(/Nunca entrou/);
    expect(screen.queryByTestId("resumo-app-estado")).toBeNull();
  });
});
