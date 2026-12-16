import * as React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AbasDaArea, BotaoIrParaAba } from "@/app/c/[org]/_abas";
import { abaValida } from "@/lib/area-do-cliente/abas";

const rotulos = { hoje: "Hoje", trabalho: "Meu trabalho", conversa: "Conversa", explorar: "Explorar", catalogo: "Catálogo" };

function montar(inicial: "hoje" | "trabalho" | "conversa" | "explorar" = "hoje") {
  return render(
    <AbasDaArea
      inicial={inicial}
      rotulos={rotulos}
      rotuloDaBarra="Atalhos da sua área"
      cor="#7c3aed"
      rodape={<footer>rodapé</footer>}
      paineis={{
        hoje: (
          <p>
            painel hoje <BotaoIrParaAba aba="conversa">Responder</BotaoIrParaAba>
          </p>
        ),
        trabalho: <p>painel trabalho</p>,
        conversa: <p>painel conversa</p>,
        explorar: <p>painel explorar</p>,
        catalogo: <p>painel catálogo</p>,
      }}
    />,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/c/magno");
});

describe("as abas da área do cliente", () => {
  it("a aba do endereço vale só se for uma das quatro", () => {
    expect(abaValida("conversa")).toBe("conversa");
    expect(abaValida("")).toBe("hoje");
    expect(abaValida(null)).toBe("hoje");
    expect(abaValida("admin")).toBe("hoje");
  });

  it("mostra uma aba por vez e guarda a escolhida no endereço", () => {
    montar();
    expect(screen.getByTestId("area-aba-hoje").hidden).toBe(false);
    expect(screen.getByTestId("area-aba-trabalho").hidden).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: "Meu trabalho" }));
    expect(screen.getByTestId("area-aba-trabalho").hidden).toBe(false);
    expect(screen.getByTestId("area-aba-hoje").hidden).toBe(true);
    expect(screen.getByRole("tab", { name: "Meu trabalho" }).getAttribute("aria-selected")).toBe("true");
    expect(window.location.search).toBe("?aba=trabalho");
    // O rodapé não pertence a aba nenhuma.
    expect(screen.getByText("rodapé")).toBeTruthy();
  });

  it("trocar de aba fecha a gaveta aberta (o <dialog> não fica modal com o painel escondido)", () => {
    render(
      <AbasDaArea
        inicial="hoje"
        rotulos={rotulos}
        rotuloDaBarra="Atalhos da sua área"
        cor="#7c3aed"
        rodape={null}
        paineis={{
          hoje: (
            <dialog open data-testid="gaveta">
              <BotaoIrParaAba aba="explorar">Ir para a mesa</BotaoIrParaAba>
            </dialog>
          ),
          trabalho: null,
          conversa: null,
          explorar: <p>painel explorar</p>,
          catalogo: null,
        }}
      />,
    );
    expect((screen.getByTestId("gaveta") as HTMLDialogElement).open).toBe(true);
    fireEvent.click(screen.getByText("Ir para a mesa"));
    expect(screen.getByTestId("area-aba-explorar").hidden).toBe(false);
    expect((screen.getByTestId("gaveta") as HTMLDialogElement).open).toBe(false);
  });

  it("um botão de dentro de uma aba leva a outra, e o voltar do navegador desfaz", () => {
    montar();
    fireEvent.click(screen.getByText("Responder"));
    expect(screen.getByTestId("area-aba-conversa").hidden).toBe(false);
    expect(window.location.search).toBe("?aba=conversa");

    act(() => {
      window.history.replaceState(null, "", "/c/magno");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByTestId("area-aba-hoje").hidden).toBe(false);
  });

  it("abre direto na aba que veio do servidor", () => {
    montar("explorar");
    expect(screen.getByTestId("area-aba-explorar").hidden).toBe(false);
    expect(screen.getByTestId("area-aba-hoje").hidden).toBe(true);
  });

  it("permite percorrer as abas com setas, Home e End, com um só ponto de tabulação", () => {
    montar();
    const hoje = screen.getByRole("tab", { name: "Hoje" });
    expect(hoje.tabIndex).toBe(0);
    fireEvent.keyDown(hoje, { key: "ArrowRight" });
    const explorar = screen.getByRole("tab", { name: "Explorar" });
    expect(document.activeElement).toBe(explorar);
    expect(explorar.getAttribute("aria-selected")).toBe("true");
    expect(hoje.tabIndex).toBe(-1);
    fireEvent.keyDown(explorar, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Meu trabalho" }));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(hoje);
  });
});
