import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { descadastrouEmail, motivoParaExcluir, POR_EMAIL } from "./elegibilidade";
import { cabecalhosDeDescadastro, lerTokenDeDescadastro, linksDeDescadastro, montarEmail, tokenDeDescadastro } from "./email";
import { normalizarEndereco } from "./exclusoes";

const ORG = "11111111-1111-4111-8111-111111111111";
const CONTATO = "22222222-2222-4222-8222-222222222222";
const CAMPANHA = "33333333-3333-4333-8333-333333333333";

let segredoAntes: string | undefined;
beforeAll(() => {
  segredoAntes = process.env.INTERNAL_SECRET;
  process.env.INTERNAL_SECRET = "segredo-de-teste-com-tamanho-bom";
});
afterAll(() => {
  process.env.INTERNAL_SECRET = segredoAntes;
});

describe("token de descadastro", () => {
  it("ida e volta devolve o mesmo alvo", () => {
    const token = tokenDeDescadastro({ organizationId: ORG, contactId: CONTATO, campaignId: CAMPANHA });
    expect(lerTokenDeDescadastro(token)).toEqual({ organizationId: ORG, contactId: CONTATO, campaignId: CAMPANHA });
  });

  it("trocar o contato no corpo invalida a assinatura", () => {
    const token = tokenDeDescadastro({ organizationId: ORG, contactId: CONTATO, campaignId: null });
    const [, assinatura] = token.split(".");
    const forjado = Buffer.from(JSON.stringify({ o: ORG, c: CAMPANHA, k: null })).toString("base64url");
    expect(lerTokenDeDescadastro(`${forjado}.${assinatura}`)).toBeNull();
  });

  it("lixo e token truncado não passam", () => {
    expect(lerTokenDeDescadastro("")).toBeNull();
    expect(lerTokenDeDescadastro("abc")).toBeNull();
    expect(lerTokenDeDescadastro("a.b.c")).toBeNull();
  });

  it("o token cabe no padrão liberado no proxy", () => {
    const token = tokenDeDescadastro({ organizationId: ORG, contactId: CONTATO, campaignId: CAMPANHA });
    const { pagina, umClique } = linksDeDescadastro("https://exemplo.com/", token);
    expect(new URL(pagina).pathname).toMatch(/^\/descadastro\/[A-Za-z0-9_-]{20,600}\.[A-Za-z0-9_-]{43}$/);
    expect(new URL(umClique).pathname).toMatch(
      /^\/api\/v1\/publico\/descadastro\/[A-Za-z0-9_-]{20,600}\.[A-Za-z0-9_-]{43}$/,
    );
    expect(cabecalhosDeDescadastro(umClique)["List-Unsubscribe"]).toBe(`<${umClique}>`);
  });
});

describe("corpo do e-mail", () => {
  const montado = montarEmail({
    corpo: "Oi Ana,\nveja <isto>\n\nLink: https://exemplo.com/oferta.",
    remetente: "Loja & Cia",
    linkDeDescadastro: "https://exemplo.com/descadastro/x",
  });

  it("escapa HTML do texto e do remetente", () => {
    expect(montado.html).toContain("veja &lt;isto&gt;");
    expect(montado.html).toContain("Loja &amp; Cia");
    expect(montado.html).not.toContain("<isto>");
  });

  it("parágrafo por linha em branco, quebra por linha simples, URL vira link sem o ponto final", () => {
    expect(montado.html).toContain("Oi Ana,<br>veja");
    expect(montado.html).toContain('<a href="https://exemplo.com/oferta">https://exemplo.com/oferta</a>.');
    expect((montado.html.match(/<p style="margin:0 0 16px">/g) ?? []).length).toBe(2);
  });

  it("o rodapé de descadastro está nas duas versões", () => {
    expect(montado.html).toContain('href="https://exemplo.com/descadastro/x"');
    expect(montado.text).toContain("https://exemplo.com/descadastro/x");
  });
});

describe("vetos do canal e-mail", () => {
  const base = { contactId: "c1", telefone: null, bloqueado: false, anonimizado: false, recusouMarketing: false };

  it("sem e-mail, e-mail torto e descadastrado ficam de fora", () => {
    expect(motivoParaExcluir({ ...base, email: null }, POR_EMAIL)).toBe("sem_email");
    expect(motivoParaExcluir({ ...base, email: "ana@" }, POR_EMAIL)).toBe("email_invalido");
    expect(motivoParaExcluir({ ...base, email: "ana@x.com", descadastrouEmail: true }, POR_EMAIL)).toBe(
      "descadastrou_email",
    );
    expect(motivoParaExcluir({ ...base, email: "ana@x.com" }, POR_EMAIL)).toBeNull();
  });

  it("recusa de marketing vale também no e-mail", () => {
    expect(motivoParaExcluir({ ...base, email: "ana@x.com", recusouMarketing: true }, POR_EMAIL)).toBe("recusou_marketing");
  });

  it("descadastrouEmail lê a marca do consent", () => {
    expect(descadastrouEmail({ email_marketing: { unsubscribed_at: "2026-12-07T00:00:00Z" } })).toBe(true);
    expect(descadastrouEmail({ marketing: { opted_out: true } })).toBe(false);
    expect(descadastrouEmail(null)).toBe(false);
  });

  it("endereço de e-mail normaliza para minúsculas, sem espaço", () => {
    expect(normalizarEndereco("  Ana@Exemplo.COM ")).toBe("ana@exemplo.com");
  });
});
