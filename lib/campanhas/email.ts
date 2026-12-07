/**
 * O E-MAIL DA CAMPANHA (migration 0973) — o corpo, o rodapé de descadastro e o
 * token que o link carrega.
 *
 * ═══ Por que texto que vira HTML, e não um editor de HTML ═══
 *
 * A campanha de e-mail aqui é a irmã da de WhatsApp: uma mensagem de pessoa
 * para pessoa, escrita como se fala, com as mesmas variáveis (`{{nome}}`,
 * saudação). O HTML é só o mínimo para a caixa de entrada mostrar parágrafo e
 * link clicável. Um editor de layout seria outro produto — e e-mail "bonito" de
 * newsletter é justamente o que os provedores jogam na aba Promoções.
 *
 * ═══ Por que o descadastro é obrigatório e de um clique ═══
 *
 * Gmail e Yahoo exigem, de quem manda em volume, o cabeçalho
 * `List-Unsubscribe` com `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
 * (RFC 8058) — sem ele, a entrega cai. E a LGPD exige que sair seja tão fácil
 * quanto entrar. O link do rodapé abre uma página com botão (um robô de
 * pré-visualização que siga o link NÃO descadastra ninguém); o POST do
 * cabeçalho descadastra direto, que é o que a RFC define.
 *
 * ═══ Por que o token é assinado e não um id ═══
 *
 * O link sai numa caixa de entrada, e um id de contato no URL permitiria a
 * qualquer um descadastrar qualquer pessoa trocando o número. A assinatura
 * (HMAC com `INTERNAL_SECRET`) prova que fomos nós que escrevemos AQUELE par
 * organização × contato. Sem validade: um descadastro tem de funcionar no
 * e-mail de um ano atrás.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface AlvoDoDescadastro {
  organizationId: string;
  contactId: string;
  /** A campanha de origem — só para o registro, não autoriza nada. */
  campaignId: string | null;
}

function segredo(): string {
  const s = process.env.INTERNAL_SECRET ?? "";
  // Sem segredo, qualquer um forjaria o token. `lib/env.ts` já exige a variável
  // no boot; esta checagem é a segunda tranca, para teste e script soltos.
  if (s.length < 16) throw new Error("INTERNAL_SECRET ausente: o link de descadastro não pode ser assinado.");
  return s;
}

function assinar(corpo: string): string {
  return createHmac("sha256", segredo()).update(`descadastro:${corpo}`).digest("base64url");
}

export function tokenDeDescadastro(alvo: AlvoDoDescadastro): string {
  const corpo = Buffer.from(
    JSON.stringify({ o: alvo.organizationId, c: alvo.contactId, k: alvo.campaignId }),
    "utf8",
  ).toString("base64url");
  return `${corpo}.${assinar(corpo)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `null` = token forjado, truncado ou de outra instalação. */
export function lerTokenDeDescadastro(token: string): AlvoDoDescadastro | null {
  const [corpo, assinatura, sobra] = (token ?? "").split(".");
  if (!corpo || !assinatura || sobra !== undefined) return null;
  const esperada = assinar(corpo);
  const a = Buffer.from(assinatura);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const bruto = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")) as Record<string, unknown>;
    const o = bruto.o;
    const c = bruto.c;
    const k = bruto.k;
    if (typeof o !== "string" || typeof c !== "string" || !UUID.test(o) || !UUID.test(c)) return null;
    return { organizationId: o, contactId: c, campaignId: typeof k === "string" && UUID.test(k) ? k : null };
  } catch {
    return null;
  }
}

/** A página que o rodapé abre, e o endereço do POST de um clique. */
export function linksDeDescadastro(baseUrl: string, token: string): { pagina: string; umClique: string } {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    pagina: `${base}/descadastro/${token}`,
    umClique: `${base}/api/v1/publico/descadastro/${token}`,
  };
}

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Endereço http(s) solto no texto vira link — depois de escapado, nunca antes. */
function linkar(escapado: string): string {
  return escapado.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)"']/g, (url) => `<a href="${url}">${url}</a>`);
}

export interface EmailMontado {
  html: string;
  text: string;
}

/**
 * O corpo final: o texto da campanha (já com as variáveis resolvidas) e o
 * rodapé com quem mandou e como sair. Parágrafo = linha em branco; quebra
 * simples = `<br>`, como a pessoa escreveu.
 */
export function montarEmail(entrada: { corpo: string; remetente: string; linkDeDescadastro: string }): EmailMontado {
  const paragrafos = entrada.corpo
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  const corpoHtml = paragrafos
    .map((p) => `<p style="margin:0 0 16px">${linkar(escapar(p)).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const remetente = escapar(entrada.remetente);
  const link = escapar(entrada.linkDeDescadastro);
  const html =
    `<!doctype html><html><body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222">` +
    `<div style="max-width:600px">${corpoHtml}` +
    `<hr style="border:none;border-top:1px solid #ddd;margin:32px 0 12px">` +
    `<p style="margin:0;font-size:12px;color:#777">Você recebeu este e-mail de ${remetente}. ` +
    `Não quer mais receber? <a href="${link}" style="color:#777">Descadastrar</a>.</p>` +
    `</div></body></html>`;
  const text =
    `${paragrafos.join("\n\n")}\n\n--\n` +
    `Você recebeu este e-mail de ${entrada.remetente}. Para não receber mais: ${entrada.linkDeDescadastro}\n`;
  return { html, text };
}

/** Os cabeçalhos de descadastro de um clique (RFC 8058). */
export function cabecalhosDeDescadastro(umClique: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${umClique}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
