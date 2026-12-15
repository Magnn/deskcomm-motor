import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api/client", () => ({ apiClient: { get: (...a: unknown[]) => get(...a) } }));

import { DeOndeVeio } from "./DeOndeVeio";
import type { OrigemDoResumo } from "./ResumoDaCliente";

function montar(origem: OrigemDoResumo) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DeOndeVeio contactId="c1" origem={origem} />
    </QueryClientProvider>,
  );
}

describe("de onde ela veio, no cartão do contato", () => {
  beforeEach(() => get.mockReset());

  it("anúncio do site no story do Instagram, com o nome do anúncio e da campanha", async () => {
    get.mockResolvedValueOnce({ data: { ad_name: "A1 - Ele sente", adset_name: null, campaign_name: "Esmeralda C1" } });
    montar({ canal: "site", rede: "Instagram", posicao: "Stories", formato: null, titulo: null });
    await waitFor(() => expect(screen.getByTestId("contato-origem").textContent).toMatch(/Campanha: Esmeralda C1/));
    expect(screen.getByTestId("contato-origem").textContent).toMatch(/Anúncio pelo site · Instagram · Story.*Anúncio: A1 - Ele sente/);
    expect(get).toHaveBeenCalledWith("/api/v1/contacts/c1/hierarquia-do-anuncio");
  });

  it("chamou direto no WhatsApp: não pergunta pelo anúncio", () => {
    montar({ canal: "whatsapp", rede: null, posicao: null, formato: null, titulo: null });
    expect(screen.getByTestId("contato-origem").textContent).toMatch(/Chamou direto no WhatsApp/);
    expect(get).not.toHaveBeenCalled();
  });
});
