/**
 * PAUSAR E REATIVAR UM ANÚNCIO — o "pausar anúncio fraco" do copiloto do piloto de tráfego, depois de a pessoa
 * aprovar. O anúncio PRECISA ser da conta conectada como padrão da organização: o id vem de uma decisão gravada, mas
 * a conferência na Meta é o que impede um token que alcança várias empresas de pausar anúncio alheio.
 * Token no cabeçalho, nunca na URL (CLAUDE.md, anti-pattern 12).
 */
import { graphVersion } from "@/lib/graph-version";

import { ErroNaMeta } from "./anuncio-com-texto-novo";

const GRAPH = "https://graph.facebook.com";

async function graph<T>(caminho: string, token: string, corpo?: Record<string, string>): Promise<T> {
  const r = await fetch(`${GRAPH}/${graphVersion()}/${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}` },
    body: corpo ? new URLSearchParams(corpo) : undefined,
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as { error?: { error_user_msg?: string; message?: string } } & T;
  if (!r.ok || j.error) throw new ErroNaMeta(j.error?.error_user_msg ?? j.error?.message ?? `Meta respondeu ${r.status}`);
  return j;
}

export async function mudarStatusDoAnuncio(token: string, e: { contaPadrao: string; adId: string; status: "ACTIVE" | "PAUSED" }): Promise<void> {
  if (!/^\d{5,30}$/.test(e.adId)) throw new ErroNaMeta("Anúncio inválido.");
  const a = await graph<{ account_id?: string }>(`${e.adId}?fields=account_id`, token);
  if (`act_${a.account_id}` !== e.contaPadrao) throw new ErroNaMeta("Esse anúncio não é da conta conectada.");
  const r = await graph<{ success?: boolean }>(e.adId, token, { status: e.status });
  if (r.success !== true) throw new ErroNaMeta("A Meta não confirmou a mudança.");
}
