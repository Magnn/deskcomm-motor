/**
 * A LINHA DO TEMPO DA CONTA — toda mudança na conta de anúncios, de quem a fez, com o antes e o depois.
 * Caderno da memória do piloto de tráfego (docs/features/piloto-de-trafego.md §2).
 *
 * Por que existe: em 15/12/2026 as três campanhas principais foram pausadas pelo Gerenciador às 00:25 e
 * nada no painel sabia — o registro do painel só vê o que é feito nele. A plataforma guarda o histórico
 * da conta; aqui ele vira linha guardada, e o piloto lê a linha em vez de perguntar de novo.
 *
 * Puro: converte a atividade crua e decide o que é "pausa" e "reativação" de campanha.
 */
import type { AtividadeCrua } from "@/lib/plataformas-de-anuncio/meta/insights";

export interface LinhaDoTempo {
  contaId: string;
  ocorridoEm: string;
  evento: string;
  objetoTipo: string | null;
  objetoId: string | null;
  objetoNome: string | null;
  autor: string | null;
  aplicativo: string | null;
  antes: string | null;
  depois: string | null;
  detalhe: Record<string, unknown>;
  /** Identidade do evento: a leitura repete a janela sem duplicar. */
  chave: string;
}

const textoOuNulo = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);

function lerExtra(bruto: string | undefined): Record<string, unknown> {
  if (!bruto) return {};
  try {
    const v = JSON.parse(bruto) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function daAtividade(contaId: string, a: AtividadeCrua): LinhaDoTempo | null {
  if (!a.event_time || !a.event_type) return null;
  const instante = new Date(a.event_time);
  if (Number.isNaN(instante.getTime())) return null;
  const extra = lerExtra(a.extra_data);
  const objetoId = textoOuNulo(a.object_id) ?? textoOuNulo(extra.campaign_id);
  return {
    contaId,
    ocorridoEm: instante.toISOString(),
    evento: a.event_type,
    objetoTipo: textoOuNulo(a.object_type),
    objetoId,
    objetoNome: textoOuNulo(a.object_name),
    autor: textoOuNulo(a.actor_name),
    aplicativo: textoOuNulo(a.application_name),
    antes: textoOuNulo(extra.old_value),
    depois: textoOuNulo(extra.new_value),
    detalhe: { ...(a.translated_event_type ? { traduzido: a.translated_event_type } : {}), ...extra },
    chave: `meta:${instante.toISOString()}:${a.event_type}:${objetoId ?? a.object_name ?? ""}`,
  };
}

/** Mudança de veiculação de campanha: "pausou" (ativa → inativa) ou "ligou" (inativa → ativa). */
export function mudancaDeVeiculacao(l: Pick<LinhaDoTempo, "evento" | "antes" | "depois">): "pausou" | "ligou" | null {
  if (l.evento !== "update_campaign_run_status") return null;
  const ativo = (v: string | null) => (v ?? "").toLowerCase().startsWith("ativ") || v === "ACTIVE";
  if (ativo(l.antes) && !ativo(l.depois)) return "pausou";
  if (!ativo(l.antes) && ativo(l.depois)) return "ligou";
  return null;
}

/** Uma frase por linha, para a ficha: "15/12 00:25 — Magno Henrique (Power Editor) pausou a campanha X". */
export function fraseDaLinha(l: LinhaDoTempo, fuso: string): string {
  const quando = new Date(l.ocorridoEm).toLocaleString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const quem = [l.autor ?? "alguém", l.aplicativo ? `(${l.aplicativo})` : null].filter(Boolean).join(" ");
  const veic = mudancaDeVeiculacao(l);
  const oQue = veic
    ? `${veic === "pausou" ? "pausou" : "ligou"} a campanha ${l.objetoNome ?? l.objetoId ?? ""}`
    : `${String(l.detalhe.traduzido ?? l.evento).toLowerCase()}: ${l.objetoNome ?? l.objetoId ?? ""}${l.antes || l.depois ? ` (${l.antes ?? "—"} → ${l.depois ?? "—"})` : ""}`;
  return `${quando.replace(",", "")} — ${quem} ${oQue}`.trim();
}

/** Eventos que a ficha mostra: os que mudam o que roda ou quanto gasta. O resto fica só guardado. */
export function importaParaAFicha(l: Pick<LinhaDoTempo, "evento">): boolean {
  return /run_status|budget|bid|create_ad|create_campaign|ad_review|delete/.test(l.evento);
}
