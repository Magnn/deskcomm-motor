import type { Message } from "@/lib/types/messaging";

/**
 * Reação no fio da conversa, como no WhatsApp: o emoji fica pendurado no balão reagido, e não vira um balão novo.
 *
 * A linha da reação continua no banco (`type = 'reaction'`, corpo `[reação: 👍 à mensagem "…"]`) porque a agente
 * precisa dela — um 👍 em "quer que eu firme?" é um sim. Só a TELA a tira do fio: medido 27/11–04/12, 477 reações
 * apareciam como um balão que repetia o texto da mensagem reagida.
 */

/** O emoji gravado por `textoDaReacao` (lib/channels/meta/ingest.ts); `null` = reação desfeita ou corpo estranho. */
export function emojiDaReacao(body: string | null | undefined): string | null {
  const m = /^\[reação: (.+?)(?: à mensagem "|\]$)/su.exec((body ?? "").trim());
  return m?.[1] ? m[1].trim() : null;
}

/**
 * Tira do fio as reações cujo balão reagido está na tela e devolve, por balão, os emojis que valem:
 * a última reação de cada lado (cliente / nós) — reagir de novo troca, desfazer apaga.
 * Reação a um balão fora da página carregada fica no fio (sem ela a reação sumiria da tela).
 */
export function separarReacoes(mensagens: Message[]): { fio: Message[]; reacoes: Map<string, string[]> } {
  const ids = new Set(mensagens.map((m) => m.id));
  const ultima = new Map<string, Map<string, string | null>>();
  const fio: Message[] = [];
  const ordenadas = [...mensagens].sort((a, b) => a.sent_at.localeCompare(b.sent_at));
  for (const m of ordenadas) {
    const alvo = m.type === "reaction" ? m.reply_to_message_id : null;
    if (!alvo || !ids.has(alvo)) continue;
    const porLado = ultima.get(alvo) ?? new Map<string, string | null>();
    porLado.set(m.direction, emojiDaReacao(m.body));
    ultima.set(alvo, porLado);
  }
  for (const m of mensagens) {
    if (m.type === "reaction" && m.reply_to_message_id && ids.has(m.reply_to_message_id)) continue;
    fio.push(m);
  }
  const reacoes = new Map<string, string[]>();
  for (const [alvo, porLado] of ultima) {
    const emojis = [...porLado.values()].filter((e): e is string => e !== null);
    if (emojis.length > 0) reacoes.set(alvo, emojis);
  }
  return { fio, reacoes };
}
