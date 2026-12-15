/**
 * O "Aconteceu?" no servidor (`area_relatos`, 0987): as compras já respondidas, gravar a resposta, a lista do painel
 * e a contagem de hoje que vira prova social no Hoje. Regras puras em `relatos.ts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { logger } from "@/lib/logger";

import type { RespostaDoRelato } from "./relatos";

/** As compras dela que já têm resposta. Antes da 0987 (ou com erro), vazio: a pergunta aparece e o gravar recusa. */
export async function comprasRespondidas(admin: SupabaseClient, orgId: string, contactId: string): Promise<Set<string>> {
  const { data, error } = await admin.from("area_relatos").select("compra_id").eq("organization_id", orgId).eq("contact_id", contactId);
  if (error) return new Set();
  return new Set(((data ?? []) as Array<{ compra_id: string }>).map((r) => r.compra_id));
}

export type ResultadoDoRelato = "gravado" | "ja_respondida" | "compra_nao_encontrada" | "indisponivel";

/** Grava a resposta. A compra tem de ser DELA nesta organização: o id vem do navegador e nunca é confiado sozinho. */
export async function gravarRelato(admin: SupabaseClient, orgId: string, contactId: string, r: RespostaDoRelato): Promise<ResultadoDoRelato> {
  const { data: compra, error: erroCompra } = await admin
    .from("revenue_ledger")
    .select("id, metadata")
    .eq("id", r.compraId)
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("event_type", "charge")
    .maybeSingle();
  if (erroCompra) return "indisponivel";
  if (!compra) return "compra_nao_encontrada";
  const meta = ((compra as { metadata: Record<string, unknown> | null }).metadata ?? {}) as Record<string, unknown>;
  const produto = String(meta.product_name ?? meta.produto ?? "").trim().slice(0, 200) || "—";
  const { error } = await admin.from("area_relatos").insert({
    organization_id: orgId,
    contact_id: contactId,
    compra_id: r.compraId,
    produto,
    aconteceu: r.aconteceu,
    texto: r.texto,
    pode_mostrar: r.podeMostrar,
  });
  if (error?.code === "23505") return "ja_respondida";
  if (error) {
    logger.warn("area.relato_falhou", { orgId, erro: error.message });
    return "indisponivel";
  }
  return "gravado";
}

export interface RelatoDoPainel {
  id: string;
  produto: string;
  texto: string;
  quando: string;
}

/** As histórias que ela autorizou mostrar, para a empresa ler e publicar (mais recentes primeiro). */
export async function relatosParaPublicar(admin: SupabaseClient, orgId: string): Promise<RelatoDoPainel[]> {
  const { data, error } = await admin
    .from("area_relatos")
    .select("id, produto, texto, created_at")
    .eq("organization_id", orgId)
    .eq("aconteceu", true)
    .eq("pode_mostrar", true)
    .not("texto", "is", null)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<{ id: string; produto: string; texto: string; created_at: string }>).map((l) => ({
    id: l.id,
    produto: l.produto,
    texto: l.texto,
    quando: l.created_at,
  }));
}

/** Quantas pessoas escreveram para a empresa desde a meia-noite do fuso dela. Número real; com erro, 0 (a linha some). */
export async function buscasDeHoje(admin: SupabaseClient, orgId: string, inicioDoDia: Date): Promise<number> {
  const { count, error } = await admin
    .from("conversations")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .gte("last_inbound_at", inicioDoDia.toISOString());
  return error ? 0 : (count ?? 0);
}
