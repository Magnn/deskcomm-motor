import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CARTA_DO_TEMA, CARTAS_DA_VITRINE, cartaPeloNome } from "@/app/c/[org]/_ilustracoes";
import { CartaoDaVitrine, FotosDasCartas } from "@/app/c/[org]/_vitrine";

/** As cartas de verdade nos cartões da vitrine (16/12/2026): a foto do baralho no lugar do desenho, quando existe. */

afterEach(cleanup);

// O `id` do baralho é o arcano + 1: Os Enamorados, O Diabo, A Estrela, O Sol, O Julgamento, O Mundo.
const COM_NUDEZ = [7, 16, 18, 20, 21, 22];

describe("cartas da vitrine", () => {
  it("⭐ nenhuma carta com nudez entra na vitrine, e a página assina todas as que os cartões podem pedir", () => {
    for (const id of [...Object.values(CARTA_DO_TEMA), ...CARTAS_DA_VITRINE]) expect(COM_NUDEZ).not.toContain(id);
    for (const id of [3, 10, 11]) expect(CARTAS_DA_VITRINE).toContain(id); // as trocas do "Só para você"
    expect(cartaPeloNome("Caminhos da Justiça")).toBe(12);
    expect(cartaPeloNome("Reconstrução do Casamento")).toBe(6);
    expect(cartaPeloNome("Abertura do Coração")).toBeUndefined();
  });

  it("⭐ com a foto, o cartão mostra a carta; sem ela, o desenho de antes", () => {
    const cartao = <CartaoDaVitrine formato="poster" icone="brilho" tema="lua" titulo="Sua meditação" />;
    const { container, unmount } = render(<FotosDasCartas.Provider value={{ 19: "https://x/19.jpg" }}>{cartao}</FotosDasCartas.Provider>);
    expect(screen.getByTestId("area-carta-do-cartao").getAttribute("src")).toBe("https://x/19.jpg");
    expect(container.querySelector("svg")).toBeNull();
    unmount();
    const sem = render(<FotosDasCartas.Provider value={{ 2: "https://x/02.jpg" }}>{cartao}</FotosDasCartas.Provider>);
    expect(screen.queryByTestId("area-carta-do-cartao")).toBeNull();
    expect(sem.container.querySelector("svg")).not.toBeNull();
  });

  it("a carta do nome vence a do tema", () => {
    render(
      <FotosDasCartas.Provider value={{ 8: "https://x/08.jpg", 12: "https://x/12.jpg" }}>
        <CartaoDaVitrine formato="poster" icone="brilho" tema="chave" carta={cartaPeloNome("Caminhos da Justiça")} titulo="Caminhos da Justiça" />
      </FotosDasCartas.Provider>,
    );
    expect(screen.getByTestId("area-carta-do-cartao").getAttribute("src")).toBe("https://x/12.jpg");
  });

  it("⭐ a vista de SERVIDOR não usa `.Provider` de contexto cliente (vira undefined e derruba a área — 16/12/2026)", () => {
    const vista = readFileSync(join(process.cwd(), "app/c/[org]/_vista.tsx"), "utf8");
    expect(vista.startsWith('"use client"')).toBe(false);
    expect(vista).not.toMatch(/<\w+\.Provider\b/);
  });
});
