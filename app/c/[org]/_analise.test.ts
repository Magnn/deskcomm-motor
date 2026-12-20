import { describe, expect, it } from "vitest";

import { enderecoDoScript, opcoesDoPostHog } from "./_analise";

describe("medição da área (PostHog)", () => {
  it("o script vem dos assets da mesma região", () => {
    expect(enderecoDoScript("https://eu.i.posthog.com")).toBe("https://eu-assets.i.posthog.com/static/array.js");
    expect(enderecoDoScript("https://us.i.posthog.com")).toBe("https://us-assets.i.posthog.com/static/array.js");
  });

  it("⭐ sem cookie, texto e campos mascarados — com ou sem gravação", () => {
    for (const gravacao of [true, false]) {
      const o = opcoesDoPostHog({ host: "https://eu.i.posthog.com", gravacao });
      expect(o.persistence).toBe("memory");
      expect(o.mask_all_text).toBe(true);
      expect(o.mask_all_element_attributes).toBe(true);
      expect(o.session_recording).toEqual({ maskAllInputs: true, maskTextSelector: "*" });
      expect(o.disable_session_recording).toBe(!gravacao);
    }
  });
});
