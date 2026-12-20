/**
 * O TIKTOK — só as chamadas à API v2 (Login Kit + Content Posting API), sem banco.
 *
 * OAuth 2 com código: consentimento em `www.tiktok.com/v2/auth/authorize/`, token em `open.tiktokapis.com/v2/oauth/token/`
 * com `client_key`/`client_secret` no corpo. O token de acesso vale 2 h; a renovação devolve um token de renovação
 * NOVO e invalida o antigo na hora — quem grava guarda os dois, ou a conexão morre na próxima renovação.
 * (Conferido em developers.tiktok.com/doc/oauth-user-access-token-management e content-posting-api-*, 20/12/2026.)
 * Limite do TikTok: no máximo 5 rascunhos não publicados por pessoa em 24 h (`spam_risk_too_many_pending_share`).
 *
 * Postagem pela CAIXA DE ENTRADA (`video.upload`): o vídeo chega no app do TikTok da pessoa, que escreve a legenda e
 * toca em publicar. É o modo que funciona antes da auditoria do app (a postagem direta de app não auditado só sai
 * PRIVADA). Envio por FILE_UPLOAD: dispensa verificar o domínio da mídia no portal do TikTok.
 */
export type Fetch = typeof fetch;

const API = "https://open.tiktokapis.com/v2";
const CONSENTIMENTO = "https://www.tiktok.com/v2/auth/authorize/";
const TETO_MS = 60_000;
const MB = 1024 * 1024;

export const ESCOPOS_DO_TIKTOK = ["user.info.basic", "video.upload"] as const;

export class TiktokError extends Error {
  constructor(public readonly status: number, public readonly detalhe: string) {
    super(detalhe);
  }
}

export interface AppDoTiktok {
  clientKey: string;
  clientSecret: string;
  redirectUri: string;
}

export function urlDeAutorizacao(app: Pick<AppDoTiktok, "clientKey" | "redirectUri">, state: string): string {
  const q = new URLSearchParams({
    client_key: app.clientKey,
    redirect_uri: app.redirectUri,
    response_type: "code",
    scope: ESCOPOS_DO_TIKTOK.join(","),
    state,
  });
  return `${CONSENTIMENTO}?${q.toString()}`;
}

export interface TokenDoTiktok {
  access: string;
  refresh: string;
  /** Instante absoluto (ISO). */
  expira_em: string;
  open_id: string;
  escopos: string[];
}

/** Lê a resposta do token. Pura; `null` = resposta sem os dois tokens ou sem o `open_id`. */
export function lerToken(bruto: unknown, agora: Date): TokenDoTiktok | null {
  if (typeof bruto !== "object" || bruto === null) return null;
  const r = bruto as Record<string, unknown>;
  const access = typeof r.access_token === "string" ? r.access_token.trim() : "";
  const refresh = typeof r.refresh_token === "string" ? r.refresh_token.trim() : "";
  const openId = typeof r.open_id === "string" ? r.open_id.trim() : "";
  if (!access || !refresh || !openId) return null;
  const segundos = Number(r.expires_in);
  const expira = new Date(agora.getTime() + (Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : 0));
  const escopos = typeof r.scope === "string" ? r.scope.split(/[\s,]+/).filter(Boolean) : [];
  return { access, refresh, expira_em: expira.toISOString(), open_id: openId, escopos };
}

/** O token vale 2 h: renova com uma hora de folga (o cron passa a cada minuto). */
export function precisaRenovar(expiraEm: string | null | undefined, agora: Date): boolean {
  const t = expiraEm ? new Date(expiraEm).getTime() : NaN;
  return Number.isNaN(t) || t - agora.getTime() < 3600 * 1000;
}

/** O TikTok responde 200 com `error.code != "ok"` em vários casos: os dois contam como recusa. */
async function lerResposta(res: Response): Promise<Record<string, unknown>> {
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const erro = (j.error ?? {}) as Record<string, unknown>;
  const codigo = typeof erro.code === "string" ? erro.code : typeof j.error === "string" ? j.error : "";
  if (!res.ok || (codigo && codigo !== "ok")) {
    const msg =
      typeof erro.message === "string" && erro.message
        ? erro.message
        : typeof j.error_description === "string"
        ? j.error_description
        : codigo || `HTTP ${res.status}`;
    throw new TiktokError(res.status, msg.slice(0, 300));
  }
  return j;
}

async function pedirToken(f: Fetch, app: AppDoTiktok, campos: Record<string, string>, agora: Date): Promise<TokenDoTiktok> {
  const res = await f(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: new URLSearchParams({ client_key: app.clientKey, client_secret: app.clientSecret, ...campos }),
    signal: AbortSignal.timeout(TETO_MS),
  });
  const token = lerToken(await lerResposta(res), agora);
  if (!token) throw new TiktokError(res.status, "o TikTok não devolveu os tokens");
  return token;
}

export function trocarCodigo(f: Fetch, app: AppDoTiktok, code: string, agora: Date): Promise<TokenDoTiktok> {
  return pedirToken(f, app, { grant_type: "authorization_code", code, redirect_uri: app.redirectUri }, agora);
}

export function renovarToken(f: Fetch, app: AppDoTiktok, refresh: string, agora: Date): Promise<TokenDoTiktok> {
  return pedirToken(f, app, { grant_type: "refresh_token", refresh_token: refresh }, agora);
}

async function chamar(f: Fetch, token: string, caminho: string, corpo?: unknown): Promise<Record<string, unknown>> {
  const res = await f(`${API}${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, ...(corpo === undefined ? {} : { "Content-Type": "application/json; charset=UTF-8" }) },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    signal: AbortSignal.timeout(TETO_MS),
  });
  return lerResposta(res);
}

export interface ContaDoTiktok {
  nome: string;
  foto: string | null;
}

export async function contaDoUsuario(f: Fetch, token: string): Promise<ContaDoTiktok> {
  const j = await chamar(f, token, "/user/info/?fields=open_id,display_name,avatar_url");
  const u = ((j.data as Record<string, unknown> | undefined)?.user ?? {}) as Record<string, unknown>;
  const nome = typeof u.display_name === "string" && u.display_name ? u.display_name : "TikTok";
  return { nome, foto: typeof u.avatar_url === "string" ? u.avatar_url : null };
}

/**
 * Como dividir o vídeo para o FILE_UPLOAD (regra do TikTok: pedaços de 5 a 64 MB, total = tamanho ÷ pedaço arredondado
 * para baixo, o último absorve a sobra até 128 MB; vídeo de até 64 MB vai inteiro). Pura.
 */
export function pedacosDoVideo(tamanho: number): { tamanhoDoPedaco: number; total: number } {
  if (tamanho <= 64 * MB) return { tamanhoDoPedaco: tamanho, total: 1 };
  const pedaco = 10 * MB;
  return { tamanhoDoPedaco: pedaco, total: Math.floor(tamanho / pedaco) };
}

/** Manda o vídeo para a caixa de entrada do TikTok. Devolve o `publish_id`, que o cron acompanha. */
export async function enviarParaACaixa(f: Fetch, token: string, video: Uint8Array, mime: string): Promise<string> {
  const { tamanhoDoPedaco, total } = pedacosDoVideo(video.byteLength);
  const j = await chamar(f, token, "/post/publish/inbox/video/init/", {
    source_info: { source: "FILE_UPLOAD", video_size: video.byteLength, chunk_size: tamanhoDoPedaco, total_chunk_count: total },
  });
  const dados = (j.data ?? {}) as Record<string, unknown>;
  const publishId = typeof dados.publish_id === "string" ? dados.publish_id : "";
  const uploadUrl = typeof dados.upload_url === "string" ? dados.upload_url : "";
  if (!publishId || !uploadUrl) throw new TiktokError(200, "o TikTok não devolveu onde enviar o vídeo");
  for (let i = 0; i < total; i++) {
    const inicio = i * tamanhoDoPedaco;
    const fim = i === total - 1 ? video.byteLength : inicio + tamanhoDoPedaco;
    const res = await f(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": mime === "video/quicktime" ? "video/quicktime" : "video/mp4", "Content-Range": `bytes ${inicio}-${fim - 1}/${video.byteLength}` },
      body: video.slice(inicio, fim),
      signal: AbortSignal.timeout(5 * TETO_MS),
    });
    if (!res.ok) throw new TiktokError(res.status, `o TikTok recusou o pedaço ${i + 1} de ${total} do vídeo`);
  }
  return publishId;
}

export type EstadoDoEnvio = { estado: "andando" } | { estado: "na_caixa" } | { estado: "publicado"; id: string | null } | { estado: "falhou"; motivo: string };

export async function estadoDoEnvio(f: Fetch, token: string, publishId: string): Promise<EstadoDoEnvio> {
  const j = await chamar(f, token, "/post/publish/status/fetch/", { publish_id: publishId });
  const d = (j.data ?? {}) as Record<string, unknown>;
  const status = typeof d.status === "string" ? d.status : "";
  if (status === "FAILED") return { estado: "falhou", motivo: typeof d.fail_reason === "string" ? d.fail_reason : "o TikTok não aceitou o vídeo" };
  if (status === "SEND_TO_USER_INBOX") return { estado: "na_caixa" };
  if (status === "PUBLISH_COMPLETE") {
    const ids = Array.isArray(d.publicaly_available_post_id) ? d.publicaly_available_post_id : [];
    return { estado: "publicado", id: ids.length ? String(ids[0]) : null };
  }
  return { estado: "andando" };
}
