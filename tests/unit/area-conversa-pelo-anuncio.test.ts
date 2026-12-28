// A conversa que o anúncio abre no chat do app (22/12/2026): o clique da página vira atribuição da venda, e a agente
// sabe que ela está no app — sem "salva o contato", sem WhatsApp para quem nem tem número.
import { describe, expect, it } from "vitest";

import { blocoDaConversaPeloApp } from "@/lib/area-do-cliente/conversa-pelo-app";
import { semCanalProprio } from "@/lib/area-do-cliente/canal-da-resposta";
import { cliqueDaQuery, origemDoAnuncio, primeiraMensagemSchema } from "@/lib/area-do-cliente/entrada-pelo-anuncio";

describe("o clique do anúncio", () => {
  it("só as chaves do clique atravessam da query da página", () => {
    expect(cliqueDaQuery({ fbclid: "IwAR1abcdefgh", utm_campaign: "cigana", frase: "oi", nome: ["Ana"], _fbp: ["fb.1.1.2", "x"] })).toEqual({
      fbclid: "IwAR1abcdefgh",
      utm_campaign: "cigana",
      _fbp: "fb.1.1.2",
    });
  });
  it("com fbclid: a ficha leva o clique (é o que a venda lê) e a linha do clique guarda _fbc/_fbp", () => {
    const o = origemDoAnuncio({ fbclid: "IwAR1abcdefgh", _fbc: "fb.1.123.IwAR1abcdefgh", _fbp: "fb.1.123.456", utm_source: "facebook", lixo: "x" });
    expect(o.sourceMetadata).toEqual({ origem: "site", entrada: "app", fbclid: "IwAR1abcdefgh", utm: { utm_source: "facebook" } });
    expect(o.queryDoClique).toEqual({ utm_source: "facebook", fbclid: "IwAR1abcdefgh", _fbc: "fb.1.123.IwAR1abcdefgh", _fbp: "fb.1.123.456" });
    expect(o.daMeta).toBe(true);
  });
  it("só utm (link da bio, outra rede) guarda a campanha mas não é anúncio da Meta", () => {
    // Medido na prova de tela de 22/12: link com só utm entrava como meta_ads.
    const o = origemDoAnuncio({ utm_source: "instagram", utm_campaign: "bio" });
    expect(o.sourceMetadata).toEqual({ origem: "site", entrada: "app", utm: { utm_source: "instagram", utm_campaign: "bio" } });
    expect(o.daMeta).toBe(false);
  });
  it("identificador com cara de injeção não entra; sem clique nenhum não há linha de clique", () => {
    const o = origemDoAnuncio({ fbclid: "a b'; drop" });
    expect(o.sourceMetadata).toEqual({ origem: "site", entrada: "app" });
    expect(o.queryDoClique).toBeNull();
  });
  it("a primeira mensagem é validada: texto obrigatório, sem campo a mais, clique limitado", () => {
    expect(primeiraMensagemSchema.safeParse({ texto: "  " }).success).toBe(false);
    expect(primeiraMensagemSchema.safeParse({ texto: "oi", contactId: "x" }).success).toBe(false);
    const muitas = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`utm_${i}`, "x"]));
    expect(primeiraMensagemSchema.safeParse({ texto: "oi", clique: muitas }).success).toBe(false);
    expect(primeiraMensagemSchema.safeParse({ texto: "oi", clique: { fbclid: "IwAR1abcdefgh" } }).success).toBe(true);
  });
});

describe("a agente sabe que ela está no app", () => {
  it("fora do app, nada muda no turno", () => {
    expect(blocoDaConversaPeloApp(null)).toBe("");
  });
  it("pelo app: sem salvar contato, sem 'o número vai sair do ar', sem convite", () => {
    const b = blocoDaConversaPeloApp("pelo_app");
    expect(b).toMatch(/salvar o seu contato/);
    expect(b).toMatch(/sair do ar/);
    expect(b).not.toMatch(/WhatsApp/);
  });
  it("só no app (sem telefone): também não pede o número e o pagamento acontece no chat", () => {
    const b = blocoDaConversaPeloApp("so_app");
    expect(b).toMatch(/não peça o número/);
    expect(b).toMatch(/comprovante/);
  });
  it("sem telefone e sem identidade de WhatsApp é quem só existe no app", () => {
    expect(semCanalProprio({ phone_number: null, wa_identity: null, wa_lid: null })).toBe(true);
    expect(semCanalProprio({ phone_number: " ", wa_identity: "", wa_lid: null })).toBe(true);
    expect(semCanalProprio({ phone_number: "+5511999990000" })).toBe(false);
    expect(semCanalProprio({ wa_lid: "123@lid" })).toBe(false);
    expect(semCanalProprio(null)).toBe(false);
  });
});
