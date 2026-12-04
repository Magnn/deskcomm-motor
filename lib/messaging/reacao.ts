import type { SupabaseClient } from "@supabase/supabase-js";

import {
  CHANNEL_SESSION_REF_COLUMNS,
  DEFAULT_CHANNEL_PROVIDER,
  getAdapter,
  resolveSessionRef,
  type ChannelSessionRef,
} from "@/lib/channels";
import { textoDaReacao } from "@/lib/channels/meta/ingest";

/**
 * Reagir com um emoji a uma mensagem da conversa — da agente (`[[REAGIR: 🙏]]` na fala) ou da Central.
 *
 * Por quê (04/12/2026): elas reagiram 482 vezes numa semana e nós nunca. A reação sai pelo canal (só quem declara
 * `react`) e vira uma linha `type = 'reaction'` com o corpo no formato da entrada (`textoDaReacao`), que a Central
 * pendura no balão (`lib/inbox/reacoes.ts`). Não carimba a conversa: reação não é resposta, não move a prévia nem
 * a janela.
 */

/** Um emoji só (com tom de pele, variação e junções). Texto não é reação. */
export function ehEmojiDeReacao(s: string): boolean {
  return s.length <= 16 && /^\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier}|‍\p{Extended_Pictographic}️?)*$/u.test(s);
}

export type ResultadoDaReacao =
  | { ok: true; messageId: string }
  | { ok: false; motivo: "emoji_invalido" | "conversa_nao_encontrada" | "canal_sem_reacao" | "mensagem_nao_encontrada" | "canal_fora_do_ar" | "gravacao" };

interface Conversa {
  contact_id: string;
  channel_session_id: string | null;
  is_group: boolean;
  group_chat_id: string | null;
  contacts: { phone_number: string | null; wa_identity: string | null; wa_lid: string | null } | null;
  channel_sessions: (ChannelSessionRef & { status: string }) | null;
}

export async function reagir(
  /** Service role: `organizationId` vem de fonte confiável (job, sessão), nunca do corpo de um pedido. */
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    conversationId: string;
    /** A mensagem reagida (id do CRM). */
    messageId: string;
    emoji: string;
    sentVia: "ai" | "user";
    userId?: string | null;
  },
): Promise<ResultadoDaReacao> {
  const emoji = input.emoji.trim();
  if (!ehEmojiDeReacao(emoji)) return { ok: false, motivo: "emoji_invalido" };

  const { data } = await supabase
    .from("conversations")
    .select(
      `contact_id, channel_session_id, is_group, group_chat_id, contacts:contact_id(phone_number, wa_identity, wa_lid), ` +
        `channel_sessions:channel_session_id(${CHANNEL_SESSION_REF_COLUMNS}, status)`,
    )
    .eq("id", input.conversationId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  const conversa = data as unknown as Conversa | null;
  if (!conversa) return { ok: false, motivo: "conversa_nao_encontrada" };
  const sessao = conversa.channel_sessions;
  const adapter = getAdapter(sessao?.provider ?? DEFAULT_CHANNEL_PROVIDER);
  if (!adapter.react) return { ok: false, motivo: "canal_sem_reacao" };
  if (!sessao || sessao.status !== "WORKING") return { ok: false, motivo: "canal_fora_do_ar" };

  const { data: alvo } = await supabase
    .from("messages")
    .select("id, external_id, body")
    .eq("id", input.messageId)
    .eq("organization_id", input.organizationId)
    .eq("conversation_id", input.conversationId)
    .maybeSingle();
  const marcada = alvo as { id: string; external_id: string | null; body: string | null } | null;
  if (!marcada?.external_id) return { ok: false, motivo: "mensagem_nao_encontrada" };

  const recipient = adapter.resolveRecipient({
    isGroup: conversa.is_group,
    groupChatId: conversa.group_chat_id,
    phoneNumber: conversa.contacts?.phone_number,
    waIdentity: conversa.contacts?.wa_identity,
    waLid: conversa.contacts?.wa_lid,
  });
  if (!recipient) return { ok: false, motivo: "conversa_nao_encontrada" };

  const { externalId } = await adapter.react({
    organizationId: input.organizationId,
    sessionRef: resolveSessionRef(sessao),
    recipient,
    messageExternalId: marcada.external_id,
    emoji,
  });

  const { data: linha, error } = await supabase
    .from("messages")
    .insert({
      organization_id: input.organizationId,
      conversation_id: input.conversationId,
      channel_session_id: conversa.channel_session_id,
      contact_id: conversa.contact_id,
      direction: "outbound",
      status: "sent",
      type: "reaction",
      body: textoDaReacao(emoji, marcada.body),
      reply_to_message_id: marcada.id,
      external_id: externalId,
      sent_via: input.sentVia,
      ...(input.userId ? { sent_by_user_id: input.userId } : {}),
      sent_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !linha) return { ok: false, motivo: "gravacao" };
  return { ok: true, messageId: (linha as { id: string }).id };
}

const MARCA_DA_REACAO = /\[\[\s*REAGIR\s*:\s*([^\]]*?)\s*\]\]/giu;

/** Tira `[[REAGIR: 🙏]]` da fala da agente; vale o primeiro emoji válido. Sem marca (ou marca inválida): `null`. */
export function separarReacaoDaMarca(texto: string): { texto: string; emoji: string | null } {
  let emoji: string | null = null;
  const limpo = texto
    .replace(MARCA_DA_REACAO, (_m, e: string) => {
      if (emoji === null && ehEmojiDeReacao(e.trim())) emoji = e.trim();
      return "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .trim();
  return { texto: limpo, emoji };
}
