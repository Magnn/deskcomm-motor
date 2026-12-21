/**
 * O raio-x guardado (`public.criativos_raio_x`, migration 0997) como a tela o lê. A linha `pendente` esquecida — o
 * processo caiu no meio do trabalho — aparece como `falhou`, para a pessoa poder pedir de novo em vez de esperar
 * para sempre.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ResultadoDoRaioX } from "@/lib/criativos/raio-x";

/** Um raio-x leva menos de 2 min; passados 10 min pendente, ninguém mais está trabalhando nele. */
export const PENDENTE_ESQUECIDO_MS = 10 * 60 * 1000;

export interface RaioXGuardado {
  id: string;
  adId: string;
  status: "pendente" | "pronto" | "falhou";
  segundoDaQueda: number | null;
  resultado: ResultadoDoRaioX | null;
  erro: string | null;
  pedidoEm: string;
}

interface Linha {
  id: string;
  meta_ad_id: string;
  status: RaioXGuardado["status"];
  segundo_da_queda: number | null;
  resultado: ResultadoDoRaioX | null;
  erro: string | null;
  created_at: string;
}

/** Pura. */
export function comoATelaVe(l: Linha, agora: number): RaioXGuardado {
  const esquecido = l.status === "pendente" && agora - Date.parse(l.created_at) > PENDENTE_ESQUECIDO_MS;
  return {
    id: l.id,
    adId: l.meta_ad_id,
    status: esquecido ? "falhou" : l.status,
    segundoDaQueda: l.segundo_da_queda,
    resultado: l.status === "pronto" ? l.resultado : null,
    erro: esquecido ? "O raio-x foi interrompido. Peça de novo." : l.erro,
    pedidoEm: l.created_at,
  };
}

export async function lerRaioX(admin: SupabaseClient, organizationId: string, adId: string): Promise<RaioXGuardado | null> {
  const { data } = await admin
    .from("criativos_raio_x")
    .select("id, meta_ad_id, status, segundo_da_queda, resultado, erro, created_at")
    .eq("organization_id", organizationId)
    .eq("meta_ad_id", adId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? comoATelaVe(data as Linha, Date.now()) : null;
}
