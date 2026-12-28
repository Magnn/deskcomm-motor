/**
 * O calendário de posts no banco: as contas que publicam e a fila que o cron processa. Regras em `regras.ts`,
 * a página em `lib/channels/messenger/publicar.ts`, passo a passo em `motor.ts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { baseDoStorage } from "@/lib/branding/logo";
import { CHANNEL_PROVIDER_MESSENGER } from "@/lib/channels/capabilities";
import * as pinterest from "@/lib/channels/pinterest/api";
import { appDoPinterest } from "@/lib/channels/pinterest/app";
import * as tiktok from "@/lib/channels/tiktok/api";
import { appDoTiktok } from "@/lib/channels/tiktok/app";
import { decryptWebhookSecret, encryptWebhookSecret } from "@/lib/webhooks/secrets";

import type { ContaParaPublicar } from "./motor";
import { PRESA_DEPOIS_DE_MS, type Rede } from "./regras";

export const BUCKET_DAS_PUBLICACOES = "publicacoes";

export interface ContaPublicavel {
  id: string;
  rede: Rede;
  nome: string;
  foto: string | null;
}

interface LinhaDaConta {
  id: string;
  messenger_page_id: string;
  display_name: string | null;
  metadata: Record<string, unknown> | null;
  messenger_page_token_encrypted?: string | null;
}

const rede = (m: Record<string, unknown> | null): Rede => (m?.social_platform === "instagram" ? "instagram" : "facebook");

function nomeDaConta(l: LinhaDaConta): string {
  const exibido = typeof l.display_name === "string" ? l.display_name : "";
  const nome = exibido.replace(/^(Messenger|Instagram)\s*·\s*/, "").trim();
  return nome || l.messenger_page_id;
}

interface LinhaDeOutraRede {
  id: string;
  rede: "pinterest" | "kwai" | "tiktok";
  ref: string;
  nome: string;
  foto: string | null;
  access_token_encrypted?: string | null;
  refresh_token_encrypted?: string | null;
  token_expira_em?: string | null;
}

/** Pinterest, Kwai (0995) e TikTok (0996): as contas fora da Meta, vivas. */
async function contasDeOutrasRedes(db: SupabaseClient, orgId: string, colunas: string, ids?: readonly string[]): Promise<LinhaDeOutraRede[]> {
  let q = db.from("contas_de_publicacao").select(colunas).eq("organization_id", orgId).is("archived_at", null);
  if (ids) q = q.in("id", [...ids]);
  const { data, error } = await q.order("created_at", { ascending: true });
  if (error) throw new Error(`publicacoes: leitura das contas de outras redes falhou: ${error.message}`);
  return (data ?? []) as unknown as LinhaDeOutraRede[];
}

/** As páginas do Facebook, os Instagrams, o Pinterest e o Kwai da organização, para escolher onde publicar. */
export async function contasPublicaveis(db: SupabaseClient, orgId: string): Promise<ContaPublicavel[]> {
  const outras = await contasDeOutrasRedes(db, orgId, "id, rede, ref, nome, foto");
  const { data, error } = await db
    .from("channel_sessions")
    .select("id, messenger_page_id, display_name, metadata")
    .eq("organization_id", orgId)
    .eq("provider", CHANNEL_PROVIDER_MESSENGER)
    .is("archived_at", null)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`publicacoes: leitura das contas falhou: ${error.message}`);
  return [
    ...((data ?? []) as LinhaDaConta[]).map((l) => ({
      id: l.id,
      rede: rede(l.metadata),
      nome: nomeDaConta(l),
      foto: typeof l.metadata?.page_picture_url === "string" ? l.metadata.page_picture_url : null,
    })),
    ...outras.map((l) => ({ id: l.id, rede: l.rede, nome: l.nome, foto: l.foto })),
  ];
}

type Fetch = typeof fetch;

/** Como cada rede com OAuth renova o acesso. */
const RENOVACAO = {
  pinterest: {
    nome: "o Pinterest",
    precisa: pinterest.precisaRenovar,
    renovar: (f: Fetch, refresh: string, agora: Date) => {
      const app = appDoPinterest();
      return app ? pinterest.renovarToken(f, app, refresh, agora) : null;
    },
  },
  tiktok: {
    nome: "o TikTok",
    precisa: tiktok.precisaRenovar,
    renovar: (f: Fetch, refresh: string, agora: Date) => {
      const app = appDoTiktok();
      return app ? tiktok.renovarToken(f, app, refresh, agora) : null;
    },
  },
} as const;

/**
 * O token da conta pronto para usar: renova com folga e grava os DOIS tokens novos (o de renovação é contínuo no
 * Pinterest e trocado a cada renovação no TikTok — guardar só o de acesso mataria a conexão). Falha vira erro na
 * conta, não exceção: as outras contas da publicação seguem.
 */
async function tokenDaConta(
  db: SupabaseClient,
  l: LinhaDeOutraRede & { rede: "pinterest" | "tiktok" },
  f: Fetch,
  agora: Date,
): Promise<{ token: string } | { erro: string }> {
  const rn = RENOVACAO[l.rede];
  const access = l.access_token_encrypted ? await decryptWebhookSecret(db, l.access_token_encrypted) : null;
  const refresh = l.refresh_token_encrypted ? await decryptWebhookSecret(db, l.refresh_token_encrypted) : null;
  if (!access || !refresh) return { erro: `${rn.nome} precisa ser reconectado` };
  if (!rn.precisa(l.token_expira_em, agora)) return { token: access };
  try {
    const pedido = rn.renovar(f, refresh, agora);
    if (!pedido) return { erro: `${rn.nome} não está configurado nesta instalação` };
    const novo = await pedido;
    const [a, r] = await Promise.all([encryptWebhookSecret(db, novo.access), encryptWebhookSecret(db, novo.refresh)]);
    if (!a || !r) return { erro: "a cifra da instalação não está ativa" };
    await db
      .from("contas_de_publicacao")
      .update({ access_token_encrypted: a, refresh_token_encrypted: r, token_expira_em: novo.expira_em, updated_at: agora.toISOString() })
      .eq("id", l.id);
    return { token: novo.access };
  } catch (e) {
    return { erro: `${rn.nome} recusou renovar o acesso (${e instanceof Error ? e.message : String(e)}): reconecte` };
  }
}

/** As contas desta publicação com o token aberto — só para o cron, que vai publicar agora. */
export async function contasParaPublicar(
  db: SupabaseClient,
  orgId: string,
  ids: readonly string[],
  opcoes: { fetch: Fetch; agora: Date },
): Promise<Map<string, ContaParaPublicar>> {
  const { data, error } = await db
    .from("channel_sessions")
    .select("id, messenger_page_id, display_name, metadata, messenger_page_token_encrypted")
    .eq("organization_id", orgId)
    .eq("provider", CHANNEL_PROVIDER_MESSENGER)
    .is("archived_at", null)
    .in("id", [...ids]);
  if (error) throw new Error(`publicacoes: leitura das contas falhou: ${error.message}`);
  const mapa = new Map<string, ContaParaPublicar>();
  for (const l of (data ?? []) as LinhaDaConta[]) {
    const token = l.messenger_page_token_encrypted ? await decryptWebhookSecret(db, l.messenger_page_token_encrypted) : null;
    if (token) mapa.set(l.id, { id: l.id, rede: rede(l.metadata), ref: l.messenger_page_id, token });
  }
  const outras = await contasDeOutrasRedes(db, orgId, "id, rede, ref, nome, foto, access_token_encrypted, refresh_token_encrypted, token_expira_em", ids);
  for (const l of outras) {
    if (l.rede === "kwai") {
      mapa.set(l.id, { id: l.id, rede: "kwai", ref: l.ref, token: "" });
      continue;
    }
    const t = await tokenDaConta(db, { ...l, rede: l.rede }, opcoes.fetch, opcoes.agora);
    mapa.set(l.id, { id: l.id, rede: l.rede, ref: l.ref, token: "token" in t ? t.token : "", ...("erro" in t ? { erro: t.erro } : {}) });
  }
  return mapa;
}

export interface LinhaDaPublicacao {
  id: string;
  organization_id: string;
  texto: string;
  formato: "post" | "reels" | "story";
  detalhes: Record<string, unknown>;
  midia_path: string | null;
  midia_tipo: "imagem" | "video" | null;
  contas: string[];
  agendado_para: string;
  status: string;
  resultado: Record<string, unknown>;
  tentativas: number;
  updated_at: string;
}

export const COLUNAS_DA_PUBLICACAO =
  "id, organization_id, texto, formato, midia_path, midia_tipo, contas, agendado_para, status, resultado, detalhes, tentativas, updated_at";

/**
 * Pega uma publicação da fila para este processo: só muda para "publicando" se ainda estiver no status lido —
 * dois crons ao mesmo tempo não publicam a mesma coisa. `null` = outro processo pegou antes.
 */
export async function pegarDaFila(db: SupabaseClient, p: LinhaDaPublicacao): Promise<boolean> {
  const { data, error } = await db
    .from("publicacoes")
    .update({ status: "publicando", tentativas: p.tentativas + 1, updated_at: new Date().toISOString() })
    .eq("id", p.id)
    .eq("status", p.status)
    .eq("updated_at", p.updated_at)
    .select("id");
  return !error && (data ?? []).length === 1;
}

/** O que está na hora: agendado vencido, Instagram ainda processando, ou preso em "publicando" (processo caiu). */
export async function filaDoMomento(db: SupabaseClient, agora: Date, limite = 20): Promise<LinhaDaPublicacao[]> {
  const presa = new Date(agora.getTime() - PRESA_DEPOIS_DE_MS).toISOString();
  const { data, error } = await db
    .from("publicacoes")
    .select(COLUNAS_DA_PUBLICACAO)
    .lte("agendado_para", agora.toISOString())
    .or(`status.in.(agendado,processando),and(status.eq.publicando,updated_at.lt.${presa})`)
    .order("agendado_para", { ascending: true })
    .limit(limite);
  if (error) throw new Error(`publicacoes: leitura da fila falhou: ${error.message}`);
  return (data ?? []) as LinhaDaPublicacao[];
}

/** A URL pública da mídia, que a Meta baixa: a base PÚBLICA do Storage, nunca o endereço interno do contêiner. */
export function urlDaMidia(caminho: string, base: string = baseDoStorage()): string | null {
  if (!base) return null;
  return `${base.replace(/\/+$/, "")}/storage/v1/object/public/${BUCKET_DAS_PUBLICACOES}/${caminho.replace(/^\/+/, "")}`;
}
