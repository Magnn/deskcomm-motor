/**
 * O PINTEREST — só as chamadas à API v5, sem banco (`lib/publicacoes/motor.ts` decide o que chamar).
 *
 * OAuth 2 com código: o consentimento em `www.pinterest.com/oauth/`, o token em `api.pinterest.com/v5/oauth/token`
 * com Basic `app_id:app_secret`. O token de acesso vale 30 dias; o de renovação é contínuo (cada renovação devolve
 * um novo, ~60 dias) — por isso a renovação devolve os DOIS e quem grava guarda os dois.
 *
 * Com o app em "Trial", o Pinterest aceita criar pins, mas eles só aparecem para a própria conta até o acesso
 * Standard ser aprovado (conferido em developers.pinterest.com/docs/key-concepts/access-tiers, 20/12/2026).
 * Só foto por enquanto: pin de vídeo é outro fluxo (upload em três passos) e não roda no sandbox.
 */
export type Fetch = typeof fetch;

const API = "https://api.pinterest.com/v5";
const CONSENTIMENTO = "https://www.pinterest.com/oauth/";
const TETO_MS = 30_000;

export const ESCOPOS_DO_PINTEREST = ["boards:read", "boards:write", "pins:read", "pins:write", "user_accounts:read"] as const;

/** Os limites do pin, conferidos antes de gravar (a recusa do Pinterest só viria na hora de publicar). */
export const LIMITES_DO_PIN = { titulo: 100, descricao: 800, alt: 500, link: 2048 } as const;

export class PinterestError extends Error {
  constructor(public readonly status: number, public readonly detalhe: string) {
    super(detalhe);
  }
}

export interface AppDoPinterest {
  appId: string;
  appSecret: string;
  redirectUri: string;
}

export function urlDeAutorizacao(app: Pick<AppDoPinterest, "appId" | "redirectUri">, state: string): string {
  const q = new URLSearchParams({
    client_id: app.appId,
    redirect_uri: app.redirectUri,
    response_type: "code",
    scope: ESCOPOS_DO_PINTEREST.join(","),
    state,
  });
  return `${CONSENTIMENTO}?${q.toString()}`;
}

export interface TokenDoPinterest {
  access: string;
  refresh: string;
  /** Instante absoluto (ISO): `expires_in` chega relativo e não pode ser guardado assim. */
  expira_em: string;
  escopos: string[];
}

/** Lê a resposta do token (troca do código ou renovação). Pura; `null` = resposta sem os dois tokens. */
export function lerToken(bruto: unknown, agora: Date): TokenDoPinterest | null {
  if (typeof bruto !== "object" || bruto === null) return null;
  const r = bruto as Record<string, unknown>;
  const access = typeof r.access_token === "string" ? r.access_token.trim() : "";
  const refresh = typeof r.refresh_token === "string" ? r.refresh_token.trim() : "";
  if (!access || !refresh) return null;
  const segundos = Number(r.expires_in);
  // Sem validade legível, nasce vencido: no pior caso renova uma vez a mais.
  const expira = new Date(agora.getTime() + (Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : 0));
  const escopos = typeof r.scope === "string" ? r.scope.split(/[\s,]+/).filter(Boolean) : [];
  return { access, refresh, expira_em: expira.toISOString(), escopos };
}

/** Renovar com um dia de folga: o token vale 30 dias e o cron passa a cada minuto. */
export function precisaRenovar(expiraEm: string | null | undefined, agora: Date): boolean {
  const t = expiraEm ? new Date(expiraEm).getTime() : NaN;
  return Number.isNaN(t) || t - agora.getTime() < 24 * 3600 * 1000;
}

async function lerResposta(res: Response): Promise<Record<string, unknown>> {
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof j.message === "string" ? j.message : typeof j.error_description === "string" ? j.error_description : `HTTP ${res.status}`;
    throw new PinterestError(res.status, msg.slice(0, 300));
  }
  return j;
}

async function pedirToken(f: Fetch, app: AppDoPinterest, campos: Record<string, string>, agora: Date): Promise<TokenDoPinterest> {
  const res = await f(`${API}/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${app.appId}:${app.appSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(campos),
    signal: AbortSignal.timeout(TETO_MS),
  });
  const token = lerToken(await lerResposta(res), agora);
  if (!token) throw new PinterestError(res.status, "o Pinterest não devolveu os tokens");
  return token;
}

export function trocarCodigo(f: Fetch, app: AppDoPinterest, code: string, agora: Date): Promise<TokenDoPinterest> {
  return pedirToken(f, app, { grant_type: "authorization_code", code, redirect_uri: app.redirectUri }, agora);
}

export function renovarToken(f: Fetch, app: AppDoPinterest, refresh: string, agora: Date): Promise<TokenDoPinterest> {
  return pedirToken(f, app, { grant_type: "refresh_token", refresh_token: refresh }, agora);
}

async function chamar(f: Fetch, token: string, metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<Record<string, unknown>> {
  const res = await f(`${API}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    signal: AbortSignal.timeout(TETO_MS),
  });
  return lerResposta(res);
}

export interface ContaDoPinterest {
  usuario: string;
  nome: string;
  foto: string | null;
}

export async function contaDoUsuario(f: Fetch, token: string): Promise<ContaDoPinterest> {
  const j = await chamar(f, token, "GET", "/user_account");
  const usuario = typeof j.username === "string" ? j.username : "";
  if (!usuario) throw new PinterestError(200, "o Pinterest não devolveu o usuário");
  const nome = typeof j.business_name === "string" && j.business_name ? j.business_name : usuario;
  return { usuario, nome, foto: typeof j.profile_image === "string" ? j.profile_image : null };
}

export interface PastaDoPinterest {
  id: string;
  nome: string;
}

/** As pastas da conta (até 250 por página; para na 4ª página — ninguém escolhe pasta numa lista de mil). */
export async function pastasDaConta(f: Fetch, token: string): Promise<PastaDoPinterest[]> {
  const pastas: PastaDoPinterest[] = [];
  let marcador: string | null = null;
  for (let pagina = 0; pagina < 4; pagina++) {
    const q = new URLSearchParams({ page_size: "250", ...(marcador ? { bookmark: marcador } : {}) });
    const j = await chamar(f, token, "GET", `/boards?${q.toString()}`);
    for (const b of Array.isArray(j.items) ? (j.items as Record<string, unknown>[]) : []) {
      if (typeof b.id === "string" && typeof b.name === "string") pastas.push({ id: b.id, nome: b.name });
    }
    marcador = typeof j.bookmark === "string" && j.bookmark ? j.bookmark : null;
    if (!marcador) break;
  }
  return pastas;
}

export interface PinParaCriar {
  pasta: string;
  titulo: string;
  descricao: string;
  link: string | null;
  alt: string | null;
  imagem: string;
}

export async function criarPin(f: Fetch, token: string, p: PinParaCriar): Promise<{ id: string; link: string }> {
  const j = await chamar(f, token, "POST", "/pins", {
    board_id: p.pasta,
    title: p.titulo.slice(0, LIMITES_DO_PIN.titulo),
    description: p.descricao.slice(0, LIMITES_DO_PIN.descricao),
    ...(p.link ? { link: p.link } : {}),
    ...(p.alt ? { alt_text: p.alt.slice(0, LIMITES_DO_PIN.alt) } : {}),
    media_source: { source_type: "image_url", url: p.imagem },
  });
  const id = typeof j.id === "string" ? j.id : "";
  if (!id) throw new PinterestError(200, "o Pinterest não devolveu o pin");
  return { id, link: `https://www.pinterest.com/pin/${id}/` };
}
