/**
 * O DIA DA OFERTA — aplica o `calendario` da oferta proativa (`config.ts`) ao dia de hoje no fuso da organização.
 *
 * `null` = dia de segurar: nenhuma oferta proativa sai (o atendimento segue normal). Dia forte = a mesma configuração com
 * o intervalo de repetição de cada oferta dividido, para o catálogo inteiro passar por quem está na conversa. Dia comum =
 * a configuração como está. Pura.
 */
import type { OfertaProativa } from "./config";

export type TipoDoDia = "forte" | "segurar" | "comum";

const DIAS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Dia do mês e da semana (0 = domingo) no fuso. Fuso inválido cai em UTC, como o resto do worker. */
export function diaNoFuso(agora: Date, timezone: string | null): { doMes: number; daSemana: number } {
  try {
    const partes = new Intl.DateTimeFormat("en-US", { timeZone: timezone ?? "UTC", day: "numeric", weekday: "short" }).formatToParts(agora);
    const doMes = Number(partes.find((p) => p.type === "day")?.value);
    const daSemana = DIAS.indexOf(partes.find((p) => p.type === "weekday")?.value ?? "");
    if (doMes > 0 && daSemana >= 0) return { doMes, daSemana };
  } catch {
    // fuso inválido: cai no UTC abaixo
  }
  return { doMes: agora.getUTCDate(), daSemana: agora.getUTCDay() };
}

export function tipoDoDia(cal: OfertaProativa["calendario"], agora: Date, timezone: string | null): TipoDoDia {
  if (!cal) return "comum";
  const { doMes, daSemana } = diaNoFuso(agora, timezone);
  // Segurar vence: domingo dia 5 é domingo.
  if (cal.dias_de_segurar_da_semana.includes(daSemana)) return "segurar";
  if (cal.dias_fortes_do_mes.includes(doMes) || cal.dias_fortes_da_semana.includes(daSemana)) return "forte";
  return "comum";
}

/** A configuração que vale hoje, ou `null` quando hoje é dia de segurar. */
export function ofertaDoDia(cfg: OfertaProativa, agora: Date, timezone: string | null): OfertaProativa | null {
  const tipo = tipoDoDia(cfg.calendario, agora, timezone);
  if (tipo === "segurar") return null;
  if (tipo === "comum" || !cfg.calendario) return cfg;
  const divisor = cfg.calendario.divisor_da_repeticao;
  return {
    ...cfg,
    ofertas: cfg.ofertas.map((o) => ({ ...o, dias_entre_repeticoes: Math.floor(o.dias_entre_repeticoes / divisor) })),
  };
}
