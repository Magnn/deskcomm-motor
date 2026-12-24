/**
 * O HOJE REDESENHADO (`config.hoje_redesenhado`, estudo de 22/12/2026, itens 8 a 15): as regras puras da tela.
 *
 * - Sinais: os quatro mais marcados na empresa ficam à vista e o resto abre em "outro sinal". Eram 12 botões do mesmo
 *   peso, o investimento mais forte do app e o mais pesado de escolher.
 * - A resposta não lida: com ela, a primeira tela tem uma ação só, ler a resposta.
 *
 * Vai para o navegador: só tipos e `TIPOS_DE_SINAL`, nada de servidor.
 */
import type { MensagemDoChat } from "./chat";
import { TIPOS_DE_SINAL, type TipoDeSinal } from "./sinais";

/** Quantos sinais ficam à vista antes do "outro sinal". */
export const SINAIS_A_VISTA = 4;

/** Os sinais em ordem de uso (mais marcados primeiro); empate ou sinal nunca marcado segue a ordem de sempre. */
export function sinaisEmOrdemDeUso(marcados: readonly string[]): TipoDeSinal[] {
  const vezes = new Map<string, number>();
  for (const tipo of marcados) vezes.set(tipo, (vezes.get(tipo) ?? 0) + 1);
  return [...TIPOS_DE_SINAL].sort((a, b) => (vezes.get(b) ?? 0) - (vezes.get(a) ?? 0) || TIPOS_DE_SINAL.indexOf(a) - TIPOS_DE_SINAL.indexOf(b));
}

/** A resposta mais recente da guia que ela ainda não leu no app (o mesmo critério do número da aba), ou `null`. */
export function respostaNaoLida(chat: readonly Pick<MensagemDoChat, "de" | "noApp" | "status" | "texto" | "quando">[]): { texto: string } | null {
  const naoLidas = chat.filter((m) => m.de === "empresa" && m.noApp && m.status !== "lida" && m.texto.trim() !== "");
  const ultima = naoLidas.reduce<(typeof naoLidas)[number] | null>((mais, m) => (!mais || Date.parse(m.quando) >= Date.parse(mais.quando) ? m : mais), null);
  return ultima ? { texto: ultima.texto.trim() } : null;
}
