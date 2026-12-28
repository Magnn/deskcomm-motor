import { describe, expect, it } from "vitest";

import { aparelhoDoNavegador } from "./aparelho";

describe("caminho de instalação pelo aparelho", () => {
  it("iPhone no Safari, Android no Chrome e computador", () => {
    expect(aparelhoDoNavegador("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")).toBe("iphone");
    expect(aparelhoDoNavegador("Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")).toBe("android");
    expect(aparelhoDoNavegador("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")).toBe("computador");
  });

  it("o navegador embutido do Instagram, Facebook e app do Google não instala: vem antes do sistema", () => {
    expect(aparelhoDoNavegador("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 345.0.0.0")).toBe("outro_app");
    expect(aparelhoDoNavegador("Mozilla/5.0 (Linux; Android 13; moto g) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0]")).toBe("outro_app");
    expect(aparelhoDoNavegador("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/330.0 Mobile/15E148 Safari/604.1")).toBe("outro_app");
  });
});
