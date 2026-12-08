/**
 * A Zernio aparece na tela? Só quando a instalação a usa: tem a chave dela (do ambiente ou da instalação) ou a
 * organização já tem um canal Zernio ativo. Fora disso, as telas dela (provedor parceiro, redes sociais por ela,
 * a escolha no onboarding) nem são montadas — decisão do dono em 07/12/2026: a AcassIA não usa mais a Zernio, e
 * Messenger, Instagram e posts saem direto pela Meta.
 *
 * Só a TELA se desliga. A ingestão em `./zernio/ingest.ts` continua: o Messenger e o Instagram a reusam.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { CHANNEL_PROVIDER_ZERNIO } from "./capabilities";
import { chaveDaInstalacao, zernioCredsFromEnv } from "./zernio/credentials";

export async function canalParceiroLigado(db: SupabaseClient, organizationId: string): Promise<boolean> {
  if (zernioCredsFromEnv()) return true;
  if (await chaveDaInstalacao().catch(() => null)) return true;
  const { count } = await db
    .from("channel_sessions")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("provider", CHANNEL_PROVIDER_ZERNIO)
    .is("archived_at", null);
  return (count ?? 0) > 0;
}
