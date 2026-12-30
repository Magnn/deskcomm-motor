/**
 * A tela dos adicionais da leitura da mão (migration 1004): desmarcados no começo, o total soma em reais e em
 * créditos, a escolha vai no pagamento, e depois de pago cada adicional vira um cartão de entrega. Com um adicional
 * por entregar, "Ler outra foto" some (abriria outra leitura e tiraria a paga da tela).
 */
import * as React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LeituraDaMaoNaArea, type MaoInicial, type MaoNaArea } from "@/app/c/[org]/_mao";
import { textosDaMao, textosDoNavegador } from "@/app/c/[org]/_textos";
import { LINHAS_DA_MAO } from "@/lib/area-do-cliente/mao";

const t = (s: string) => s;
const tm = textosDaMao(t);
const tx = textosDoNavegador(t);
const ID = "0d7c1c2e-4a51-4c38-9a0f-3b1f8a2c9e11";

const mao = (extra: Partial<MaoNaArea> = {}): MaoNaArea => ({
  id: ID,
  quando: "2026-12-29T12:00:00Z",
  paga: false,
  linhas: LINHAS_DA_MAO.map((linha) => ({ linha, visto: `traço da ${linha}`, leitura: linha === "coracao" ? "leitura do coração" : null })),
  sintese: null,
  passo: null,
  duasMaos: null,
  pergunta: null,
  ...extra,
});
const paga = (extra: Partial<MaoNaArea> = {}) =>
  mao({ paga: true, linhas: LINHAS_DA_MAO.map((linha) => ({ linha, visto: "v", leitura: `leitura da ${linha}` })), sintese: "síntese", passo: "passo", ...extra });

const inicial = (m: MaoNaArea): MaoInicial => ({
  preco: "R$ 15,00",
  precoCents: 1500,
  adicionais: { duas_maos: 1490, pergunta: 990 },
  creditos: 15,
  saldo: 100,
  restamHoje: 2,
  maos: [m],
});

const resposta = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ data }) }) as Response;
const so = (s: string) => s.replace(/\s/g, " ");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("os adicionais no checkout da mão", () => {
  it("começam desmarcados; marcar soma o total e os créditos; a escolha vai no pagamento", async () => {
    const fetch = vi.fn(async () => resposta({ paga: true, saldo: 70, mao: paga({ duasMaos: { outra: null } }) }));
    vi.stubGlobal("fetch", fetch);
    render(<LeituraDaMaoNaArea slug="mm" cor="#e7d9b8" tx={tx} tm={tm} inicial={inicial(mao())} />);

    const duas = screen.getByTestId("area-mao-adicional-duas_maos");
    expect(duas.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("area-mao-adicional-pergunta").getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByTestId("area-mao-total")).toBeNull();
    expect(screen.getByTestId("area-mao-creditos").textContent).toContain("15");

    fireEvent.click(duas);
    expect(duas.getAttribute("aria-checked")).toBe("true");
    expect(so(screen.getByTestId("area-mao-total").textContent ?? "")).toContain("R$ 29,90");
    expect(screen.getByTestId("area-mao-creditos").textContent).toContain("30");

    await act(async () => {
      fireEvent.click(screen.getByTestId("area-mao-creditos"));
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/v1/area/publica/mm/mao/${ID}/liberar`);
    expect(JSON.parse(String(init.body))).toEqual({ forma: "creditos", adicionais: ["duas_maos"] });

    // Paga com "As duas mãos": aparece o cartão da outra foto, e "Ler outra foto" some.
    expect(screen.getByTestId("area-mao-fotografar-outra")).toBeTruthy();
    expect(screen.queryByText(tm.novaFoto)).toBeNull();
  });

  it("sem escolher nada, o pagamento vai como antes (sem adicionais)", async () => {
    const fetch = vi.fn(async () => resposta({ paga: true, saldo: 85, mao: paga() }));
    vi.stubGlobal("fetch", fetch);
    render(<LeituraDaMaoNaArea slug="mm" cor="#e7d9b8" tx={tx} tm={tm} inicial={inicial(mao())} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("area-mao-creditos"));
    });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ forma: "creditos" });
    expect(screen.getByText(tm.novaFoto)).toBeTruthy();
  });

  it("a pergunta paga: escrever, enviar e ver a resposta", async () => {
    const fetch = vi.fn(async () => resposta(paga({ pergunta: { pergunta: "e o meu trabalho?", resposta: "A sua linha do destino…" } })));
    vi.stubGlobal("fetch", fetch);
    render(<LeituraDaMaoNaArea slug="mm" cor="#e7d9b8" tx={tx} tm={tm} inicial={inicial(paga({ pergunta: { pergunta: null, resposta: null } }))} />);

    expect(screen.queryByText(tm.novaFoto)).toBeNull();
    const enviar = screen.getByTestId("area-mao-enviar-pergunta") as HTMLButtonElement;
    expect(enviar.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("area-mao-pergunta-texto"), { target: { value: "e o meu trabalho?" } });
    expect(enviar.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(enviar);
    });
    // A tela paga também pede o áudio da leitura: aqui interessa só a chamada da pergunta.
    const chamada = (fetch.mock.calls as unknown as Array<[string, RequestInit]>).find(([u]) => u.endsWith("/pergunta"));
    expect(chamada).toBeDefined();
    const [, init] = chamada!;
    expect(JSON.parse(String(init.body))).toEqual({ pergunta: "e o meu trabalho?" });
    expect(screen.getByText("A sua linha do destino…")).toBeTruthy();
    expect(screen.getByText(tm.novaFoto)).toBeTruthy();
  });

  it("a outra mão já lida aparece com o que foi visto", () => {
    render(
      <LeituraDaMaoNaArea slug="mm" cor="#e7d9b8" tx={tx} tm={tm} inicial={inicial(paga({ duasMaos: { outra: { visto: "mais funda", leitura: "as duas lado a lado" } } }))} />,
    );
    expect(screen.getByTestId("area-mao-duas").textContent).toContain("as duas lado a lado");
    expect(screen.queryByTestId("area-mao-fotografar-outra")).toBeNull();
  });
});
