import { describe, expect, it } from "vitest";

import { appDoGoogleDaArea, caminhoDoRetorno, emitirEstado, lerIdentidade, urlDeConsentimento, verificarEstado } from "./google";

const SEGREDO = "um-segredo-de-teste-bem-comprido";
const AGORA = new Date("2026-12-14T15:00:00Z");
const CLIENTE = "123-abc.apps.googleusercontent.com";

const token = (c: Record<string, unknown>) =>
  `x.${Buffer.from(JSON.stringify(c), "utf8").toString("base64url")}.y`;
const valido = {
  iss: "https://accounts.google.com",
  aud: CLIENTE,
  exp: AGORA.getTime() / 1000 + 600,
  email: "Maria@Gmail.com",
  email_verified: true,
  name: "Maria Silva",
};

describe("appDoGoogleDaArea", () => {
  it("só existe com as duas variáveis", () => {
    expect(appDoGoogleDaArea({ AREA_GOOGLE_CLIENT_ID: "a", AREA_GOOGLE_CLIENT_SECRET: "b" })).toEqual({ clientId: "a", clientSecret: "b" });
    expect(appDoGoogleDaArea({ AREA_GOOGLE_CLIENT_ID: "a", AREA_GOOGLE_CLIENT_SECRET: " " })).toBeNull();
    expect(appDoGoogleDaArea({})).toBeNull();
  });
});

describe("o state", () => {
  it("vale no mesmo navegador (nonce do cookie), na mesma área e no prazo", () => {
    const { estado, nonce } = emitirEstado("magno", { segredo: SEGREDO, agora: AGORA });
    expect(verificarEstado(estado, { segredo: SEGREDO, agora: AGORA, slug: "magno", nonceDoCookie: nonce })).toBe(true);
  });
  it("recusa outro navegador, outra área, vencido, adulterado ou sem cookie", () => {
    const { estado, nonce } = emitirEstado("magno", { segredo: SEGREDO, agora: AGORA });
    expect(verificarEstado(estado, { segredo: SEGREDO, agora: AGORA, slug: "magno", nonceDoCookie: "outro" })).toBe(false);
    expect(verificarEstado(estado, { segredo: SEGREDO, agora: AGORA, slug: "outra", nonceDoCookie: nonce })).toBe(false);
    expect(verificarEstado(estado, { segredo: SEGREDO, agora: new Date(AGORA.getTime() + 11 * 60_000), slug: "magno", nonceDoCookie: nonce })).toBe(false);
    expect(verificarEstado(`${estado}0`, { segredo: SEGREDO, agora: AGORA, slug: "magno", nonceDoCookie: nonce })).toBe(false);
    expect(verificarEstado(estado, { segredo: SEGREDO, agora: AGORA, slug: "magno", nonceDoCookie: null })).toBe(false);
    expect(verificarEstado(estado, { segredo: "outro-segredo-bem-comprido-tambem", agora: AGORA, slug: "magno", nonceDoCookie: nonce })).toBe(false);
  });
});

describe("a URL do Google", () => {
  it("pede só e-mail e perfil, com a escolha de conta", () => {
    const u = new URL(urlDeConsentimento({ clientId: CLIENTE }, { redirectUri: `https://meumisterio.com${caminhoDoRetorno("magno")}`, estado: "s" }));
    expect(u.searchParams.get("scope")).toBe("openid email profile");
    expect(u.searchParams.get("prompt")).toBe("select_account");
    expect(u.searchParams.get("redirect_uri")).toBe("https://meumisterio.com/api/v1/area/publica/magno/google/callback");
  });
});

describe("lerIdentidade", () => {
  it("devolve o e-mail confirmado em minúsculas e o nome", () => {
    expect(lerIdentidade(token(valido), { clientId: CLIENTE, agora: AGORA })).toEqual({ email: "maria@gmail.com", nome: "Maria Silva" });
  });
  it("recusa e-mail não confirmado, outro destinatário, outro emissor, vencido ou lixo", () => {
    expect(lerIdentidade(token({ ...valido, email_verified: false }), { clientId: CLIENTE, agora: AGORA })).toBeNull();
    expect(lerIdentidade(token({ ...valido, aud: "outro-app" }), { clientId: CLIENTE, agora: AGORA })).toBeNull();
    expect(lerIdentidade(token({ ...valido, iss: "https://evil.example" }), { clientId: CLIENTE, agora: AGORA })).toBeNull();
    expect(lerIdentidade(token({ ...valido, exp: AGORA.getTime() / 1000 - 1 }), { clientId: CLIENTE, agora: AGORA })).toBeNull();
    expect(lerIdentidade("nao-e-jwt", { clientId: CLIENTE, agora: AGORA })).toBeNull();
    expect(lerIdentidade(undefined, { clientId: CLIENTE, agora: AGORA })).toBeNull();
  });
});
