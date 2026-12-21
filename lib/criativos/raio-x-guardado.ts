/**
 * O raio-x guardado (`public.criativos_raio_x`, migration 0997) como a tela o lê. A linha `pendente` esquecida — o
 * processo caiu no meio do trabalho — aparece como `falhou`, para a pessoa poder pedir de novo em vez de esperar
 * para sempre.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ResultadoDaPrevisao } from "@/lib/criativos/nota-antes-de-postar";
import type { ResultadoDoRaioX } from "@/lib/criativos/raio-x";

/** Um raio-x leva menos de 2 min; passados 10 min pendente, ninguém mais está trabalhando nele. */
export const PENDENTE_ESQUECIDO_MS = 10 * 60 * 1000;

/** `anuncio` traz o raio-x com a curva real; `envio` traz a nota antes de postar (estimativa). */
export type RaioXGuardado = RaioXGuardadoBase &
  ({ origem: "anuncio"; resultado: ResultadoDoRaioX | null } | { origem: "envio"; resultado: ResultadoDaPrevisao | null });

interface RaioXGuardadoBase {
  id: string;
  adId: string | null;
  nome: string;
  status: "pendente" | "pronto" | "falhou";
  segundoDaQueda: number | null;
  erro: string | null;
  pedidoEm: string;
}

interface Linha {
  id: string;
  meta_ad_id: string | null;
  origem: "anuncio" | "envio";
  nome: string;
  status: RaioXGuardado["status"];
  segundo_da_queda: number | null;
  resultado: unknown;
  erro: string | null;
  created_at: string;
}

/** Pura. */
export function comoATelaVe(l: Linha, agora: number): RaioXGuardado {
  const esquecido = l.status === "pendente" && agora - Date.parse(l.created_at) > PENDENTE_ESQUECIDO_MS;
  const base = {
    id: l.id,
    adId: l.meta_ad_id,
    nome: l.nome,
    status: esquecido ? ("falhou" as const) : l.status,
    segundoDaQueda: l.segundo_da_queda,
    erro: esquecido ? "O raio-x foi interrompido. Peça de novo." : l.erro,
    pedidoEm: l.created_at,
  };
  const pronto = l.status === "pronto" ? l.resultado : null;
  return l.origem === "envio"
    ? { ...base, origem: "envio", resultado: pronto as ResultadoDaPrevisao | null }
    : { ...base, origem: "anuncio", resultado: pronto as ResultadoDoRaioX | null };
}

const COLUNAS = "id, meta_ad_id, origem, nome, status, segundo_da_queda, resultado, erro, created_at";

/** O pedido pelo id (a nota antes de postar não tem anúncio para buscar). */
export async function lerRaioXPorId(admin: SupabaseClient, organizationId: string, id: string): Promise<RaioXGuardado | null> {
  const { data } = await admin.from("criativos_raio_x").select(COLUNAS).eq("organization_id", organizationId).eq("id", id).maybeSingle();
  return data ? comoATelaVe(data as Linha, Date.now()) : null;
}

export async function lerRaioX(admin: SupabaseClient, organizationId: string, adId: string): Promise<RaioXGuardado | null> {
  const { data } = await admin
    .from("criativos_raio_x")
    .select(COLUNAS)
    .eq("organization_id", organizationId)
    .eq("meta_ad_id", adId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? comoATelaVe(data as Linha, Date.now()) : null;
}
