/**
 * GET /api/v1/tiktok/oauth/callback — a volta do consentimento do TikTok.
 *
 * Chega SEM sessão (cookie `SameSite=Strict`): organização e pessoa vêm do `state` assinado.
 *   código → tokens → de quem é a conta (open_id + nome) → cifra → grava (ou reconecta a mesma) → volta ao calendário.
 * Toda saída é uma PONTE (200 com HTML same-origin), não 302 (porquê em `lib/auth/ponte-de-volta.ts`).
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { audit } from "@/lib/audit";
import { respostaDePonte } from "@/lib/auth/ponte-de-volta";
import { marcaDaSaida } from "@/lib/branding/saida";
import { contaDoUsuario, trocarCodigo } from "@/lib/channels/tiktok/api";
import { appDoTiktok, verificarEstadoDoTiktok } from "@/lib/channels/tiktok/app";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptWebhookSecret } from "@/lib/webhooks/secrets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function voltar(parametros: Record<string, string>): Promise<Response> {
  const marca = await marcaDaSaida(null);
  return respostaDePonte(`/app/publicacoes?${new URLSearchParams(parametros).toString()}`, marca.nome, "Voltando para o calendário…");
}

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const url = new URL(req.url);

  const estado = verificarEstadoDoTiktok(url.searchParams.get("state"), { segredo: env.INTERNAL_SECRET, agora: new Date() });
  if (estado === null) return voltar({ erro: "tiktok_sessao_expirada" });

  const app = appDoTiktok();
  if (!app) return voltar({ erro: "tiktok_nao_configurado" });

  const code = url.searchParams.get("code");
  if (!code) return voltar({ erro: url.searchParams.get("error") ? "tiktok_recusado" : "tiktok_sem_codigo" });

  try {
    const agora = new Date();
    const token = await trocarCodigo(fetch, app, code, agora);
    const conta = await contaDoUsuario(fetch, token.access);
    const db = createAdminClient();
    const [access, refresh] = await Promise.all([encryptWebhookSecret(db, token.access), encryptWebhookSecret(db, token.refresh)]);
    if (!access || !refresh) return voltar({ erro: "tiktok_cifra_indisponivel" });

    const linha = {
      nome: conta.nome,
      foto: conta.foto,
      access_token_encrypted: access,
      refresh_token_encrypted: refresh,
      token_expira_em: token.expira_em,
      conectado_por: estado.userId,
      updated_at: agora.toISOString(),
    };
    const { data: existente } = await db
      .from("contas_de_publicacao")
      .select("id")
      .eq("organization_id", estado.organizationId)
      .eq("rede", "tiktok")
      .eq("ref", token.open_id)
      .is("archived_at", null)
      .maybeSingle();
    const gravado = existente
      ? await db.from("contas_de_publicacao").update(linha).eq("id", (existente as { id: string }).id).select("id").single()
      : await db.from("contas_de_publicacao").insert({ ...linha, organization_id: estado.organizationId, rede: "tiktok", ref: token.open_id }).select("id").single();
    if (gravado.error) throw new Error(gravado.error.message);

    void audit({
      action: "publicacao.conta_conectada",
      actorUserId: estado.userId,
      organizationId: estado.organizationId,
      resourceType: "conta_de_publicacao",
      resourceId: (gravado.data as { id: string }).id,
      requestId,
      metadata: { rede: "tiktok", reconectada: !!existente, escopos: token.escopos },
    });
    return voltar({ conectado: "tiktok" });
  } catch (err) {
    logger.error("[tiktok.oauth] a volta do consentimento falhou", { requestId, erro: err instanceof Error ? err.message : String(err) });
    return voltar({ erro: "tiktok_falhou" });
  }
}
