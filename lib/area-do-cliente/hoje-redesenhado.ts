/**
 * O HOJE REDESENHADO (`config.hoje_redesenhado`, estudo de 22/12/2026, itens 8 a 15): as regras puras da tela.
 *
 * - Sinais: os quatro mais marcados na empresa ficam à vista e o resto abre em "outro sinal". Eram 12 botões do mesmo
 *   peso, o investimento mais forte do app e o mais pesado de escolher.
 * - A resposta não lida: com ela, a primeira tela tem uma ação só, ler a resposta.
 *
 * Vai para o navegador: só tipos e `TIPOS_DE_SINAL`, nada de servidor.
 */
import { emSilencio } from "./avisos";
import type { MensagemDoChat } from "./chat";
import { TIPOS_DE_SINAL, type TipoDeSinal } from "./sinais";

/** Abre a gaveta do Círculo na aba Leituras: a oferta no pico leva até ela, e é lá que se paga. */
export const EVENTO_ABRIR_CIRCULO = "area-abrir-circulo";

/** A janela da oferta do Círculo, em dias desde a última compra paga: nem logo depois de pagar, nem para sempre. */
export const DIAS_DA_OFERTA_DO_CIRCULO = { de: 2, ate: 30 } as const;

/**
 * Item 14: o Círculo oferecido depois de ela ler a carta, a quem pagou uma leitura nos últimos dias
 * (`DIAS_DA_OFERTA_DO_CIRCULO`) e ainda não está no Círculo. Respeita o mesmo silêncio dos avisos (22h–8h).
 */
export function ofertaDoCirculoNoPico(p: { circuloLigado: boolean; noCirculo: boolean; diasDesdeACompra: number | null; hora: number }): boolean {
  const naJanela = p.diasDesdeACompra !== null && p.diasDesdeACompra >= DIAS_DA_OFERTA_DO_CIRCULO.de && p.diasDesdeACompra <= DIAS_DA_OFERTA_DO_CIRCULO.ate;
  return p.circuloLigado && !p.noCirculo && naJanela && !emSilencio(p.hora);
}

/** Dias inteiros desde a compra paga (não estornada) mais recente; `null` = nunca pagou. */
export function diasDesdeAUltimaCompra(compras: readonly { quando: string; estornada: boolean }[], agora: Date): number | null {
  const ultima = Math.max(...compras.filter((c) => !c.estornada).map((c) => Date.parse(c.quando)));
  return Number.isFinite(ultima) ? Math.floor((agora.getTime() - ultima) / 86_400_000) : null;
}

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
