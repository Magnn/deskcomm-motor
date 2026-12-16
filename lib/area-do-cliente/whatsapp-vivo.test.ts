import { describe, expect, it } from "vitest";

import { escolherWhatsappDaArea, formasDoNumero } from "./whatsapp-vivo";

describe("WhatsApp do botão da área", () => {
  it("⭐ número configurado caído: vai para um dos números vivos (16/11/2026)", () => {
    expect(escolherWhatsappDaArea("5569900000001", false, ["5569900000002", "5569900000003"], () => 0.9)).toBe("5569900000003");
  });

  it("configurado vivo fica, e sem nenhum vivo também fica o configurado", () => {
    expect(escolherWhatsappDaArea("5569900000001", true, ["5569900000002"])).toBe("5569900000001");
    expect(escolherWhatsappDaArea("5569900000001", false, [])).toBe("5569900000001");
    expect(escolherWhatsappDaArea(undefined, false, ["5569900000002"])).toBeUndefined();
  });

  it("⭐ o número da configuração casa com a conexão gravada com '+' (16/12/2026)", () => {
    expect(formasDoNumero("556981087336")).toContain("+556981087336");
    expect(formasDoNumero("+55 69 8108-7336")).toEqual(["556981087336", "+556981087336"]);
  });
});
