import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api/client", () => ({
  apiClient: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { OfertasParaVender } from "./OfertasParaVender";

const doisDiasAtras = new Date(Date.now() - 2 * 86_400_000 - 3_600_000).toISOString();

function montar(sugerida: string | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <OfertasParaVender conversationId="conv1" sugerida={sugerida} />
    </QueryClientProvider>,
  );
  return { invalidar };
}

describe("vender agora: botões de oferta", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    get.mockResolvedValue({
      data: {
        ofertas: [
          { nome: "Pergunta nova", preco_cents: 2700, quando: null, tipo: "extra", ofertada_em: doisDiasAtras },
          { nome: "Sinastria", preco_cents: 9700, quando: null, tipo: "extra", ofertada_em: null },
        ],
      },
    });
  });

  it("a sugerida vem primeiro; cada botão diz o preço e se já foi ofertado", async () => {
    montar("Sinastria");
    const botoes = await screen.findAllByTestId("oferta-botao");
    expect(botoes[0]!.textContent).toMatch(/Sinastria.*Sugerida para ela agora.*97,00/);
    expect(botoes[1]!.textContent).toMatch(/Pergunta nova.*Já falamos disso há 2 dias.*27,00/);
    expect(get).toHaveBeenCalledWith("/api/v1/conversations/conv1/ofertas");
  });

  it("o clique pede o rascunho com o NOME da oferta (o preço é do servidor) e atualiza a caixa de revisão", async () => {
    post.mockResolvedValue({ data: { draft: "…", draft_id: "d1", status: "pending" } });
    const { invalidar } = montar();
    const [pergunta] = await screen.findAllByTestId("oferta-botao");
    fireEvent.click(pergunta!);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/conversations/conv1/draft-reply", { oferta: "Pergunta nova" }));
    await waitFor(() => expect(invalidar).toHaveBeenCalledWith({ queryKey: ["reply-drafts", "conv1"] }));
  });

  it("agente sem tabela de preços: diz isso em vez de botões vazios", async () => {
    get.mockResolvedValueOnce({ data: { ofertas: [] } });
    montar();
    expect(await screen.findByText("O agente desta conversa não tem ofertas na tabela de preços.")).toBeTruthy();
  });
});
