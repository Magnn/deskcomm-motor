import { describe, expect, it } from "vitest";
import { cookiesDeSessaoDaArea, FORMA_DO_TOKEN_NO_PROXY, novaValidadeDaSessao, renovaSessaoNesta, SEGUNDOS_DA_SESSAO } from "./sessao-deslizante";
import { FORMA_DO_TOKEN } from "./token";
import { nomeDoCookieDaArea, VALIDADE_DA_SESSAO_DIAS } from "./vocabulario";

const TOKEN = "a".repeat(43);

describe("a sessão da área desliza", () => {
  it("reemite só na página da área, nunca na rota de entrada nem na API", () => {
    expect(renovaSessaoNesta("GET", "/c/cigana-esmeralda")).toBe(true);
    expect(renovaSessaoNesta("GET", "/c/cigana-esmeralda/")).toBe(true);
    expect(renovaSessaoNesta("GET", "/c/cigana-esmeralda/entrar/xyz")).toBe(false);
    expect(renovaSessaoNesta("POST", "/c/cigana-esmeralda")).toBe(false);
    expect(renovaSessaoNesta("GET", "/api/v1/area/publica/cigana-esmeralda/chat")).toBe(false);
    expect(renovaSessaoNesta("GET", "/app/inbox")).toBe(false);
  });

  it("pega só o cookie de sessão da área, com token na forma certa", () => {
    const nome = nomeDoCookieDaArea("cigana-esmeralda");
    expect(
      cookiesDeSessaoDaArea([
        { name: nome, value: TOKEN },
        { name: "sb-painel-auth", value: TOKEN },
        { name: nome, value: "curto" },
        { name: "area_x", value: `${TOKEN};Domain=mal` },
      ]),
    ).toEqual([{ name: nome, value: TOKEN }]);
  });

  it("o proxy aceita o mesmo formato de token que a área gera", () => {
    expect(FORMA_DO_TOKEN_NO_PROXY.source).toBe(FORMA_DO_TOKEN.source);
  });

  it("a nova validade é a validade inteira a partir de agora", () => {
    const agora = Date.UTC(2026, 11, 22, 17);
    expect(SEGUNDOS_DA_SESSAO).toBe(VALIDADE_DA_SESSAO_DIAS * 86_400);
    expect(new Date(novaValidadeDaSessao(agora)).getTime() - agora).toBe(VALIDADE_DA_SESSAO_DIAS * 86_400_000);
  });
});
