/**
 * O CARTÃO DE PROGRESSO da espera da leitura (22/12/2026): os passos avançam pelo relógio, o último nunca ganha o
 * "feito", e a frase de calma só aparece na espera longa. Ver `app/c/[org]/_progresso.tsx`.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CartaoDeProgresso, passoEmAndamento } from "@/app/c/[org]/_progresso";

const PASSOS = [
  { texto: "Na mesa", aPartirDeMs: 0 },
  { texto: "Virando", aPartirDeMs: 1_000 },
  { texto: "Lendo", aPartirDeMs: 3_000 },
  { texto: "Escrevendo", aPartirDeMs: 6_000 },
];

const estados = () => Array.from(document.querySelectorAll("li")).map((li) => li.getAttribute("data-estado"));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("cartão de progresso", () => {
  it("o passo em andamento é o último que já começou", () => {
    expect(passoEmAndamento(PASSOS, 0)).toBe(0);
    expect(passoEmAndamento(PASSOS, 2_999)).toBe(1);
    expect(passoEmAndamento(PASSOS, 3_000)).toBe(2);
    expect(passoEmAndamento(PASSOS, 60_000)).toBe(3);
  });

  it("⭐ avança pelo relógio, e o último passo fica em andamento até o cartão sair de cena", () => {
    render(<CartaoDeProgresso passos={PASSOS} demorando="Calma" demorandoAposMs={15_000} testid="prog" />);
    expect(estados()).toEqual(["agora", "depois", "depois", "depois"]);
    act(() => vi.advanceTimersByTime(3_100));
    expect(estados()).toEqual(["feito", "feito", "agora", "depois"]);
    act(() => vi.advanceTimersByTime(60_000));
    expect(estados()).toEqual(["feito", "feito", "feito", "agora"]);
  });

  it("a frase de calma só vem na espera longa, e o leitor de tela ouve o passo atual", () => {
    render(<CartaoDeProgresso passos={PASSOS} demorando="Calma" demorandoAposMs={15_000} />);
    expect(screen.getByRole("status").textContent).toBe("Na mesa");
    expect(screen.queryAllByText("Calma")).toHaveLength(0);
    act(() => vi.advanceTimersByTime(15_000));
    expect(screen.getAllByText("Calma").length).toBeGreaterThan(0);
  });

  it("recriar a lista de passos num novo render não zera o relógio", () => {
    const { rerender } = render(<CartaoDeProgresso passos={[...PASSOS]} />);
    act(() => vi.advanceTimersByTime(3_100));
    rerender(<CartaoDeProgresso passos={[...PASSOS]} />);
    expect(estados()).toEqual(["feito", "feito", "agora", "depois"]);
  });
});
