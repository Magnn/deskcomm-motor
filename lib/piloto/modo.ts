/**
 * O modo do piloto de tráfego da organização: `organizations.settings.piloto_trafego.modo`.
 * Qualquer valor fora da lista é "desligado" — o piloto nunca liga por engano.
 */
export type ModoDoPiloto = "desligado" | "sombra" | "copiloto";

export function modoDoPiloto(settings: unknown): ModoDoPiloto {
  if (!settings || typeof settings !== "object") return "desligado";
  const p = (settings as { piloto_trafego?: unknown }).piloto_trafego;
  if (!p || typeof p !== "object") return "desligado";
  const modo = (p as { modo?: unknown }).modo;
  return modo === "sombra" || modo === "copiloto" ? modo : "desligado";
}

/** A carta diária no WhatsApp da equipe: ligada por padrão; `piloto_trafego.carta = false` desliga. */
export function cartaLigada(settings: unknown): boolean {
  const p = settings && typeof settings === "object" ? (settings as { piloto_trafego?: unknown }).piloto_trafego : null;
  return !(p && typeof p === "object" && (p as { carta?: unknown }).carta === false);
}

/**
 * O laboratório (fase 4): gera variação no Estúdio para anúncio cansado e a sobe PAUSADA na Meta. Desligado por
 * padrão — gasta IA e cria anúncio na conta; `piloto_trafego.laboratorio = true` liga. Só roda com o piloto ligado.
 */
export function laboratorioLigado(settings: unknown): boolean {
  if (modoDoPiloto(settings) === "desligado") return false;
  const p = (settings as { piloto_trafego: { laboratorio?: unknown } }).piloto_trafego;
  return p.laboratorio === true;
}

/** Teto diário de verba do copiloto: a soma dos orçamentos das campanhas ligadas não passa disto. `null` = sem teto. */
export function tetoDiarioCents(settings: unknown): number | null {
  const p = settings && typeof settings === "object" ? (settings as { piloto_trafego?: { teto_diario_cents?: unknown } }).piloto_trafego : null;
  const v = p?.teto_diario_cents;
  return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;
}
