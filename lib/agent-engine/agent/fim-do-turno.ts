/**
 * O TURNO JÁ TERMINOU: depois do envio, um passo só de anotação encerra o laço de ferramentas.
 *
 * Medido em 04/12/2026 (1.171 turnos, 6 h): 88% dos turnos terminavam com uma volta a mais ao modelo
 * sem ferramenta nenhuma — ele relia ~30 mil tokens só para escrever um texto que é jogado fora,
 * porque já houve envio (`falaEmTextoSolto` devolve null). Quando o último passo, depois de um envio
 * aceito, só anotou (nota ou etapa), essa volta não é feita: 43% dos turnos, 18% dos tokens do turno
 * e o tempo de uma chamada inteira. Fica de fora quando o agendamento de retorno está disponível e
 * ainda não foi usado — ele não tem reserva em outro lugar, e a nota e a etapa têm (resumo e
 * classificador de etapa rodam em todo turno).
 */

export const SO_ANOTACAO: ReadonlySet<string> = new Set(["save_lead_note", "update_lead_state"]);

interface ChamadaDoPasso {
  toolName: string;
}
interface ResultadoDoPasso {
  toolName: string;
  output?: unknown;
}
export interface PassoDoTurno {
  toolCalls?: ReadonlyArray<ChamadaDoPasso>;
  toolResults?: ReadonlyArray<ResultadoDoPasso>;
}

const aceito = (r: ResultadoDoPasso) =>
  r.toolName === "send_message" && typeof r.output === "object" && r.output !== null && (r.output as { ok?: unknown }).ok === true;

/** Pura. `ferramentasDoTurno` = os nomes das ferramentas que o modelo tem neste turno. */
export function turnoJaTerminou(passos: ReadonlyArray<PassoDoTurno>, ferramentasDoTurno: readonly string[]): boolean {
  const ultimo = passos[passos.length - 1];
  const chamadas = (ultimo?.toolCalls ?? []).map((c) => c.toolName);
  if (chamadas.length === 0 || !chamadas.every((n) => SO_ANOTACAO.has(n))) return false;
  if (!passos.some((p) => (p.toolResults ?? []).some(aceito))) return false;
  const usou = (n: string) => passos.some((p) => (p.toolCalls ?? []).some((c) => c.toolName === n));
  if (ferramentasDoTurno.includes("schedule_followup") && !usou("schedule_followup")) return false;
  return true;
}
