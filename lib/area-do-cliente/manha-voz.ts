/**
 * A VOZ DA MANHÃ — a carta do dia falada com a voz que o agente usa no WhatsApp (18/12/2026).
 *
 * Reaproveita o gerador das notas de voz (`prepararNotasDeVoz`): mesma voz, mesmas reservas, mesmo prazo. Só o formato
 * muda: mp3 (`previa`), que todo navegador toca — o Safari não toca o Ogg/Opus do WhatsApp. O nome do arquivo é a
 * impressão do texto e da voz, então a mesma manhã nunca é sintetizada duas vezes: antes de gerar, tenta assinar o
 * arquivo do dia. Falha = `null`, e a manhã segue em texto.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { dependenciasReaisDeNota, nomeDaNota, prepararNotasDeVoz } from "@/lib/agent-engine/agent/nota-de-voz";
import { logger } from "@/lib/logger";
import { sintetizarNota, textoParaFala } from "@/lib/voz/sintetizar";
import { lerVoiceReply, type VoiceReplyConfig } from "@/lib/voz/tipos";

const BUCKET = "whatsapp-media";
/** A manhã inteira numa nota só: a carta (até ~110 palavras) e o gesto cabem com folga. */
const TETO_DA_NOTA = 3000;
const VALIDADE_DO_LINK_S = 3600;

async function vozDoAgente(admin: SupabaseClient, organizationId: string): Promise<VoiceReplyConfig | null> {
  const { data } = await admin
    .from("ai_agents")
    .select("config")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .is("archived_at", null)
    .order("is_default", { ascending: false });
  for (const a of (data ?? []) as { config: unknown }[]) {
    const voz = lerVoiceReply(a.config);
    if (voz) return { ...voz, max_chars_per_note: TETO_DA_NOTA };
  }
  return null;
}

async function assinar(admin: SupabaseClient, caminho: string): Promise<string | null> {
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(caminho, VALIDADE_DO_LINK_S);
  return error || !data?.signedUrl ? null : data.signedUrl;
}

export async function vozDaManha(
  admin: SupabaseClient,
  d: { organizationId: string; contactId: string; fala: string },
): Promise<string | null> {
  const config = await vozDoAgente(admin, d.organizationId);
  if (!config) return null;
  const pasta = `area-manha-${d.contactId}`;
  const gravada = await assinar(admin, `${d.organizationId}/${pasta}/${nomeDaNota(config, textoParaFala(d.fala))}`);
  if (gravada) return gravada;
  try {
    const deps = dependenciasReaisDeNota(logger);
    const notas = await prepararNotasDeVoz(
      { ...deps, sintetizar: (p) => sintetizarNota({ ...p, formato: "previa" }) },
      { tenantId: d.organizationId, conversationId: pasta, texto: d.fala, config },
    );
    if (!notas.ok || notas.notas.length === 0) {
      logger.warn("[area.manha] voz não gerada", { organization_id: d.organizationId, motivo: notas.ok ? "sem_nota" : notas.motivo });
      return null;
    }
    return assinar(admin, notas.notas[0]!.storagePath);
  } catch (err) {
    logger.warn("[area.manha] voz falhou", { organization_id: d.organizationId, motivo: (err instanceof Error ? err.message : String(err)).slice(0, 200) });
    return null;
  }
}
