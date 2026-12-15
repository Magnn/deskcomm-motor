/**
 * O modo do piloto de tráfego da organização: `organizations.settings.piloto_trafego.modo`.
 * Qualquer valor fora da lista é "desligado" — o piloto nunca liga por engano.
 */
export type ModoDoPiloto = "desligado" | "sombra";

export function modoDoPiloto(settings: unknown): ModoDoPiloto {
  if (!settings || typeof settings !== "object") return "desligado";
  const p = (settings as { piloto_trafego?: unknown }).piloto_trafego;
  if (!p || typeof p !== "object") return "desligado";
  return (p as { modo?: unknown }).modo === "sombra" ? "sombra" : "desligado";
}

/** A carta diária no WhatsApp da equipe: ligada por padrão; `piloto_trafego.carta = false` desliga. */
export function cartaLigada(settings: unknown): boolean {
  const p = settings && typeof settings === "object" ? (settings as { piloto_trafego?: unknown }).piloto_trafego : null;
  return !(p && typeof p === "object" && (p as { carta?: unknown }).carta === false);
}
