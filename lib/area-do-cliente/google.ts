/**
 * ENTRAR NA ÁREA COM O GOOGLE — o caminho mais rápido para a cliente entrar ou criar a conta no app.
 *
 * Pedido do dono em 14/12/2026: a conversa das clientes que já pagaram vai para o app (a área), porque a mensagem
 * de atendimento pelo WhatsApp oficial é paga; e entrar tem de ser rápido. Até aqui a área só abria pelo link
 * pessoal ou pelo código de 6 números no e-mail.
 *
 * ─── Por que não o login da equipe ───────────────────────────────────────────────────────────────
 * A cliente final não tem usuário no Auth (`lib/area-do-cliente/sessao.ts`): um usuário do Auth atravessaria o
 * `proxy.ts` como se fosse da equipe. Então este é um OAuth PRÓPRIO, com app separado (`AREA_GOOGLE_CLIENT_ID`), que
 * só serve para descobrir o e-mail que o Google CONFIRMOU — a mesma prova do código por e-mail, sem a espera. Com o
 * e-mail, a sessão é a de sempre (`area_sessoes`, origem "google", migration 0978).
 *
 * ─── O `state` ───────────────────────────────────────────────────────────────────────────────────
 * HMAC-SHA256 com `INTERNAL_SECRET`, prazo curto, comparação em tempo constante — a mesma construção de
 * `lib/plataformas-de-anuncio/google/estado.ts`, duplicada de propósito (eixos sem relação). Carrega o slug da
 * organização e um nonce que também vai num cookie do navegador: o retorno só vale no MESMO navegador que pediu.
 *
 * Tudo aqui é puro, menos `trocarCodigoPeloEmail` (rede, com `fetch` injetável).
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const ENDERECO_DE_CONSENTIMENTO = "https://accounts.google.com/o/oauth2/v2/auth";
export const ENDERECO_DE_TOKEN = "https://oauth2.googleapis.com/token";
export const ESCOPOS = "openid email profile";
export const VALIDADE_DO_ESTADO_MS = 10 * 60 * 1000;
const EMISSORES = new Set(["accounts.google.com", "https://accounts.google.com"]);

export interface AppDoGoogleDaArea {
  clientId: string;
  clientSecret: string;
}

/** O app OAuth da área, ou `null` quando a instalação não tem (o botão não aparece). Puro. */
export function appDoGoogleDaArea(env: { AREA_GOOGLE_CLIENT_ID?: string; AREA_GOOGLE_CLIENT_SECRET?: string }): AppDoGoogleDaArea | null {
  const clientId = env.AREA_GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.AREA_GOOGLE_CLIENT_SECRET?.trim() ?? "";
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** O caminho de retorno, relativo à origem pública da área. Tem de estar registrado no Google Cloud. */
export function caminhoDoRetorno(slug: string): string {
  return `/api/v1/area/publica/${slug}/google/callback`;
}

/** O nome do cookie que guarda o nonce do pedido, por área. */
export function cookieDoNonce(slug: string): string {
  return `area_google_${slug.replace(/[^a-z0-9]/g, "_")}`;
}

function assinar(carga: string, segredo: string): Buffer {
  return createHmac("sha256", segredo).update(carga, "utf8").digest();
}

function segredoUsavel(segredo: string): string {
  const s = segredo?.trim() ?? "";
  if (s.length < 16) throw new Error("INTERNAL_SECRET ausente ou curto demais: o retorno do Google não teria como ser verificado");
  return s;
}

export function emitirEstado(slug: string, opcoes: { segredo: string; agora: Date; nonce?: string }): { estado: string; nonce: string } {
  const segredo = segredoUsavel(opcoes.segredo);
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) throw new Error("slug inválido para o state");
  const nonce = opcoes.nonce?.trim() || randomBytes(16).toString("hex");
  const carga = `${slug}.${nonce}.${opcoes.agora.getTime() + VALIDADE_DO_ESTADO_MS}`;
  return { estado: `${Buffer.from(carga, "utf8").toString("base64url")}.${assinar(carga, segredo).toString("hex")}`, nonce };
}

/** O conteúdo do `state` quando é nosso, desta área, deste navegador e ainda vale; senão `null`. */
export function verificarEstado(
  estado: string | null | undefined,
  opcoes: { segredo: string; agora: Date; slug: string; nonceDoCookie: string | null | undefined },
): boolean {
  if (!estado || !opcoes.nonceDoCookie) return false;
  const segredo = segredoUsavel(opcoes.segredo);
  const [codificada, assinaturaHex] = estado.split(".");
  // Hex exato: `Buffer.from(hex)` ignora um dígito sobrando no fim, e uma assinatura com lixo colado passaria.
  if (!codificada || !assinaturaHex || estado.split(".").length !== 2 || !/^[0-9a-f]{64}$/.test(assinaturaHex)) return false;
  const carga = Buffer.from(codificada, "base64url").toString("utf8");
  const esperada = assinar(carga, segredo);
  const recebida = Buffer.from(assinaturaHex, "hex");
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return false;
  const [slug, nonce, expira] = carga.split(".");
  if (slug !== opcoes.slug || !nonce || nonce !== opcoes.nonceDoCookie) return false;
  return Number(expira) >= opcoes.agora.getTime();
}

export function urlDeConsentimento(app: Pick<AppDoGoogleDaArea, "clientId">, opcoes: { redirectUri: string; estado: string }): string {
  const p = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: opcoes.redirectUri,
    response_type: "code",
    scope: ESCOPOS,
    state: opcoes.estado,
    // Mostra a escolha de conta: no celular com duas contas Google, entrar com a errada abriria outra ficha.
    prompt: "select_account",
  });
  return `${ENDERECO_DE_CONSENTIMENTO}?${p.toString()}`;
}

export interface IdentidadeDoGoogle {
  email: string;
  nome: string | null;
}

/**
 * Lê o `id_token` que veio DIRETO do endpoint de token do Google (TLS, com o nosso segredo): a assinatura não precisa
 * ser conferida, mas emissor, destinatário, validade e e-mail verificado sim. `null` = não abre sessão. Pura.
 */
export function lerIdentidade(idToken: unknown, opcoes: { clientId: string; agora: Date }): IdentidadeDoGoogle | null {
  if (typeof idToken !== "string") return null;
  const partes = idToken.split(".");
  if (partes.length !== 3 || !partes[1]) return null;
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!EMISSORES.has(String(c.iss))) return null;
  if (c.aud !== opcoes.clientId) return null;
  if (typeof c.exp !== "number" || c.exp * 1000 < opcoes.agora.getTime()) return null;
  if (c.email_verified !== true && c.email_verified !== "true") return null;
  const email = typeof c.email === "string" ? c.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return null;
  const nome = typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 120) : null;
  return { email, nome };
}

/** Troca o `code` pelo e-mail confirmado. `null` em qualquer falha (o motivo vai no log de quem chama). */
export async function trocarCodigoPeloEmail(
  app: AppDoGoogleDaArea,
  opcoes: { codigo: string; redirectUri: string; agora: Date; fetchImpl?: typeof fetch },
): Promise<{ ok: true; identidade: IdentidadeDoGoogle } | { ok: false; motivo: string }> {
  const r = await (opcoes.fetchImpl ?? fetch)(ENDERECO_DE_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opcoes.codigo,
      client_id: app.clientId,
      client_secret: app.clientSecret,
      redirect_uri: opcoes.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
  }).catch((e: unknown) => ({ ok: false, status: 0, json: async () => ({ error: e instanceof Error ? e.message : "rede" }) }) as Response);
  const corpo = (await r.json().catch(() => null)) as { id_token?: unknown; error?: unknown } | null;
  if (!r.ok || !corpo) return { ok: false, motivo: `token: ${r.status} ${String(corpo?.error ?? "")}`.slice(0, 160) };
  const identidade = lerIdentidade(corpo.id_token, { clientId: app.clientId, agora: opcoes.agora });
  return identidade ? { ok: true, identidade } : { ok: false, motivo: "id_token recusado (emissor, destinatário, validade ou e-mail não confirmado)" };
}
