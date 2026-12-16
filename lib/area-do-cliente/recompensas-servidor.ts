/** As recompensas no servidor (`recompensas.ts`): ler a sequência e pagar o que a configuração manda. Nunca lança. */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerConfigDaArea } from "./config";
import { configDosCreditos, moverCreditos } from "./creditos-servidor";
import { diaNoFuso } from "./dados";
import { completouSeteDias, referenciaDoAviso, referenciaDosSeteDias, sequenciaDeDias, type Sequencia } from "./recompensas";
import { logger } from "@/lib/logger";

export interface ConfigDasRecompensas {
  aviso: number;
  sete_dias: number;
}

/** Quanto cada recompensa paga nesta organização (0 = desligada; tudo 0 sem os créditos ligados). */
export function recompensasDaOrg(settings: unknown): ConfigDasRecompensas {
  const area = lerConfigDaArea(settings);
  if (!configDosCreditos(area.creditos).ativo) return { aviso: 0, sete_dias: 0 };
  return { aviso: area.recompensas?.aviso ?? 0, sete_dias: area.recompensas?.sete_dias ?? 0 };
}

async function settingsDaOrg(admin: SupabaseClient, orgId: string): Promise<unknown> {
  const { data } = await admin.from("organizations").select("settings").eq("id", orgId).maybeSingle();
  return (data as { settings: unknown } | null)?.settings;
}

/** A sequência de cartas reveladas da pessoa, nos últimos 120 dias, no fuso da empresa. */
export async function sequenciaDaCliente(admin: SupabaseClient, orgId: string, contactId: string, fuso: string, agora = new Date()): Promise<Sequencia> {
  const { data } = await admin
    .from("area_eventos")
    .select("created_at")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("tipo", "carta_do_dia")
    .gte("created_at", new Date(agora.getTime() - 120 * 24 * 3_600_000).toISOString())
    .limit(400);
  const dias = ((data ?? []) as { created_at: string }[]).map((l) => diaNoFuso(l.created_at, fuso));
  return sequenciaDeDias(dias, diaNoFuso(agora.toISOString(), fuso));
}

/** Depois de revelar a carta: se fechou mais 7 dias e a empresa paga por isso, credita (uma vez por dia de fechamento). */
export async function recompensarSequencia(
  admin: SupabaseClient,
  org: { id: string; fuso: string },
  contactId: string,
): Promise<{ sequencia: Sequencia; premio: number } | null> {
  try {
    const sequencia = await sequenciaDaCliente(admin, org.id, contactId, org.fuso);
    const { sete_dias } = recompensasDaOrg(await settingsDaOrg(admin, org.id));
    if (sete_dias <= 0 || !completouSeteDias(sequencia)) return { sequencia, premio: 0 };
    const hoje = diaNoFuso(new Date().toISOString(), org.fuso);
    const r = await moverCreditos(admin, { organizationId: org.id, contactId, delta: sete_dias, motivo: "recompensa", referencia: referenciaDosSeteDias(contactId, hoje) });
    return { sequencia, premio: r.resultado === "aplicado" ? sete_dias : 0 };
  } catch (err) {
    logger.warn("[area.recompensas] sequência não recompensada", { organization_id: org.id, erro: err instanceof Error ? err.message.slice(0, 200) : String(err) });
    return null;
  }
}

/** Depois de ligar o aviso: a recompensa de uma vez só, se a empresa paga por isso. Devolve os créditos dados (0 = nada). */
export async function recompensarAviso(admin: SupabaseClient, orgId: string, contactId: string): Promise<number> {
  try {
    const { aviso } = recompensasDaOrg(await settingsDaOrg(admin, orgId));
    if (aviso <= 0) return 0;
    const r = await moverCreditos(admin, { organizationId: orgId, contactId, delta: aviso, motivo: "recompensa", referencia: referenciaDoAviso(contactId) });
    return r.resultado === "aplicado" ? aviso : 0;
  } catch (err) {
    logger.warn("[area.recompensas] aviso não recompensado", { organization_id: orgId, erro: err instanceof Error ? err.message.slice(0, 200) : String(err) });
    return 0;
  }
}
