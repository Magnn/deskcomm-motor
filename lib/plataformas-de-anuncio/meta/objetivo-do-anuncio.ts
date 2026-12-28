/**
 * EM QUE SINAL A CAMPANHA DESTE ANÚNCIO APRENDE: a compra do pixel ou a compra do número do WhatsApp.
 *
 * É o que decide para onde a venda vai (`destinoDaConversaoMeta`), porque ela só pode ir a UM lugar: o Gerenciador soma
 * o conjunto do número com o pixel, e o mesmo `event_id` não deduplica entre dois conjuntos de dados. Medido de 14 a
 * 23/12/2026, com a venda indo aos dois: 147 compras mostradas, 81 do número mais 66 do pixel.
 *
 * Lê o `optimization_goal`, nunca o pixel do conjunto nem o nome dele: há conjunto que aprende pelo número e mesmo
 * assim tem o pixel preenchido.
 */
import { logger } from "@/lib/logger";

import { classificarErroGraph, montarUrl } from "./insights";

const TEMPO_LIMITE_MS = 10_000;

/**
 * `indisponivel` = instabilidade ou cota: quem chama tenta de novo, sem escolher destino no escuro (o reenvio poderia
 * cair no outro conjunto e contar a venda duas vezes). Anúncio apagado ou sem permissão = `numero`, o destino padrão.
 */
export async function sinalDoAnuncio(
  token: string,
  adId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<"pixel" | "numero" | "indisponivel"> {
  try {
    const resposta = await fetchImpl(montarUrl(encodeURIComponent(adId), { fields: "adset{optimization_goal}" }), {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    const corpo = (await resposta.json()) as { adset?: { optimization_goal?: string }; error?: { code?: number } };
    if (resposta.ok) return corpo.adset?.optimization_goal === "OFFSITE_CONVERSIONS" ? "pixel" : "numero";
    const falha = classificarErroGraph(resposta.status, corpo.error?.code ?? null);
    logger.warn("[ads.meta.objetivo] leitura recusada", { ad_id: adId, status: resposta.status, falha });
    return falha === "transitorio" || falha === "limite_de_chamadas" ? "indisponivel" : "numero";
  } catch {
    return "indisponivel";
  }
}
