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
