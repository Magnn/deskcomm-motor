import { describe, expect, it } from "vitest";

import { lerToken, precisaRenovar, urlDeAutorizacao } from "./api";

const agora = new Date("2026-12-20T12:00:00Z");

describe("o token do Pinterest", () => {
  it("guarda a validade como instante absoluto e exige os dois tokens", () => {
    expect(lerToken({ access_token: "pina_a", refresh_token: "pinr_b", expires_in: 2592000, scope: "pins:write,boards:read" }, agora)).toEqual({
      access: "pina_a",
      refresh: "pinr_b",
      expira_em: "2027-01-19T12:00:00.000Z",
      escopos: ["pins:write", "boards:read"],
    });
    expect(lerToken({ access_token: "pina_a" }, agora)).toBeNull();
  });

  it("renova com um dia de folga, e sem validade conhecida renova já", () => {
    expect(precisaRenovar("2026-12-25T12:00:00Z", agora)).toBe(false);
    expect(precisaRenovar("2026-12-21T06:00:00Z", agora)).toBe(true);
    expect(precisaRenovar(null, agora)).toBe(true);
  });

  it("o consentimento pede os cinco escopos e devolve o state", () => {
    const u = new URL(urlDeAutorizacao({ appId: "1", redirectUri: "https://acassia.tech/api/v1/pinterest/oauth/callback" }, "abc"));
    expect(u.origin + u.pathname).toBe("https://www.pinterest.com/oauth/");
    expect(u.searchParams.get("scope")).toBe("boards:read,boards:write,pins:read,pins:write,user_accounts:read");
    expect(u.searchParams.get("state")).toBe("abc");
  });
});
