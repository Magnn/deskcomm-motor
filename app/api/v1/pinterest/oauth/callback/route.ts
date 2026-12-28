/**
 * GET /api/v1/pinterest/oauth/callback — a volta do consentimento do Pinterest.
 *
 * Chega SEM sessão (o cookie é `SameSite=Strict` e não viaja numa navegação vinda de outro site): organização e
 * pessoa vêm do `state` assinado, nunca de parâmetro que o navegador possa trocar.
 *
 *   código → tokens → de quem é a conta → cifra → grava (ou reconecta a mesma conta) → volta ao calendário.
 *
 * Toda saída é uma PONTE (200 com HTML same-origin), não 302: num redirect vindo do Pinterest o cookie Strict não
 * viajaria e a pessoa cairia em `/login` (porquê completo em `lib/auth/ponte-de-volta.ts`).
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { audit } from "@/lib/audit";
import { respostaDePonte } from "@/lib/auth/ponte-de-volta";
import { marcaDaSaida } from "@/lib/branding/saida";
import { contaDoUsuario, trocarCodigo } from "@/lib/channels/pinterest/api";
import { appDoPinterest, verificarEstadoDoPinterest } from "@/lib/channels/pinterest/app";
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

  const estado = verificarEstadoDoPinterest(url.searchParams.get("state"), { segredo: env.INTERNAL_SECRET, agora: new Date() });
  if (estado === null) return voltar({ erro: "pinterest_sessao_expirada" });

  const app = appDoPinterest();
  if (!app) return voltar({ erro: "pinterest_nao_configurado" });

  const code = url.searchParams.get("code");
  if (!code) return voltar({ erro: url.searchParams.get("error") ? "pinterest_recusado" : "pinterest_sem_codigo" });

  try {
    const agora = new Date();
    const token = await trocarCodigo(fetch, app, code, agora);
    const conta = await contaDoUsuario(fetch, token.access);
    const db = createAdminClient();
    const [access, refresh] = await Promise.all([encryptWebhookSecret(db, token.access), encryptWebhookSecret(db, token.refresh)]);
    if (!access || !refresh) return voltar({ erro: "pinterest_cifra_indisponivel" });

    const ref = conta.usuario.toLowerCase();
    const linha = {
      nome: conta.nome,
      foto: conta.foto,
      access_token_encrypted: access,
      refresh_token_encrypted: refresh,
      token_expira_em: token.expira_em,
      conectado_por: estado.userId,
      updated_at: agora.toISOString(),
    };
    // Reconectar a MESMA conta troca os tokens da linha viva (o índice único é parcial, então não há upsert).
    const { data: existente } = await db
      .from("contas_de_publicacao")
      .select("id")
      .eq("organization_id", estado.organizationId)
      .eq("rede", "pinterest")
      .eq("ref", ref)
      .is("archived_at", null)
      .maybeSingle();
    const gravado = existente
      ? await db.from("contas_de_publicacao").update(linha).eq("id", (existente as { id: string }).id).select("id").single()
      : await db.from("contas_de_publicacao").insert({ ...linha, organization_id: estado.organizationId, rede: "pinterest", ref }).select("id").single();
    if (gravado.error) throw new Error(gravado.error.message);

    void audit({
      action: "publicacao.conta_conectada",
      actorUserId: estado.userId,
      organizationId: estado.organizationId,
      resourceType: "conta_de_publicacao",
      resourceId: (gravado.data as { id: string }).id,
      requestId,
      // O @ e os escopos: o que permite reconhecer no histórico. Nenhum token.
      metadata: { rede: "pinterest", usuario: ref, reconectada: !!existente, escopos: token.escopos },
    });
    return voltar({ conectado: "pinterest" });
  } catch (err) {
    logger.error("[pinterest.oauth] a volta do consentimento falhou", { requestId, erro: err instanceof Error ? err.message : String(err) });
    return voltar({ erro: "pinterest_falhou" });
  }
}
