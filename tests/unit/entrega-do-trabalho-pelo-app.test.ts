import { describe, expect, it } from "vitest";

import { DIAS_DE_USO_DO_APP, textoDoAvisoDaEntrega, usaOApp } from "@/lib/area-do-cliente/canal-da-resposta";
import { MARCA_DA_ENTREGA_DO_TRABALHO } from "@/lib/area-do-cliente/marcas";
import { corpoDoEnvio } from "@/lib/agent-engine/edge/crm/send-message";
import { ehNomeDeFluxoDeEntrega } from "@/lib/catalogo/fluxos-de-entrega";

/**
 * A entrega do trabalho pelo app (14/12/2026): mensagem de fluxo "Entrega — …" vai para o app de quem já usa o app,
 * com aviso curto pelo canal; quem nunca abriu o app recebe pelo canal, como sempre.
 */
const AGORA = new Date("2026-12-14T15:00:00Z");
const diasAtras = (d: number) => new Date(AGORA.getTime() - d * 86_400_000).toISOString();

describe("usaOApp", () => {
  it("abriu o app nos últimos 30 dias: usa", () => {
    expect(usaOApp(diasAtras(1), AGORA)).toBe(true);
    expect(usaOApp(diasAtras(DIAS_DE_USO_DO_APP), AGORA)).toBe(true);
  });
  it("nunca abriu, ou faz mais de 30 dias: a entrega segue pelo canal", () => {
    expect(usaOApp(null, AGORA)).toBe(false);
    expect(usaOApp(diasAtras(DIAS_DE_USO_DO_APP + 1), AGORA)).toBe(false);
    expect(usaOApp("não é data", AGORA)).toBe(false);
  });
});

describe("o aviso da entrega", () => {
  it("diz que chegou a próxima etapa, no app com o nome dele, com o link", () => {
    const t = textoDoAvisoDaEntrega("Maria Silva", "Meu Mistério", "https://x/entrar/abc");
    expect(t).toBe("Maria, chegou a próxima etapa do seu trabalho no seu app Meu Mistério 🌙 Toca aqui pra abrir: https://x/entrar/abc");
  });
  it("sem nome e sem nome do app, ainda faz sentido", () => {
    expect(textoDoAvisoDaEntrega(null, null, "L")).toBe("chegou a próxima etapa do seu trabalho no seu app 🌙 Toca aqui pra abrir: L");
  });
});

describe("o fluxo de entrega", () => {
  it("é o que começa por \"Entrega\", a mesma régua do catálogo", () => {
    expect(ehNomeDeFluxoDeEntrega("Entrega — Cigana Esmeralda")).toBe(true);
    expect(ehNomeDeFluxoDeEntrega("entrega — Sons")).toBe(true);
    expect(ehNomeDeFluxoDeEntrega("Recuperação")).toBe(false);
    expect(ehNomeDeFluxoDeEntrega(null)).toBe(false);
  });
});

describe("a marca no envio", () => {
  const base = { tenantId: "t", leadId: "l", jobId: "j", seq: 1, conversationId: "c", body: "oi" };
  it("vai no metadata só quando a mensagem é da entrega", () => {
    expect(corpoDoEnvio({ ...base, entregaDoTrabalho: true }, "k").metadata).toMatchObject({ [MARCA_DA_ENTREGA_DO_TRABALHO]: true });
    expect(corpoDoEnvio(base, "k").metadata).not.toHaveProperty(MARCA_DA_ENTREGA_DO_TRABALHO);
  });
});
