/**
 * Webhook da Meta (Cloud API) — verificação e parse. **Puro e síncrono**: nada
 * aqui toca banco nem rede, para que cada regra seja testável sem ambiente.
 *
 * Duas diferenças em relação ao webhook do WAHA (`lib/waha/ingest.ts`), e as duas
 * já morderam quem tentou reaproveitar o outro:
 *
 *   1. **HMAC SHA-256, não SHA-512**, e o header vem prefixado: `X-Hub-Signature-256:
 *      sha256=<hex>`. Comparar sem tirar o prefixo reprova sempre.
 *   2. **A chave é o App Secret**, não um segredo por sessão. Um App Secret vale para
 *      todas as WABAs do app — por isso a rota ainda usa token no path, para amarrar
 *      o payload a UMA organização antes de confiar nele.
 *
 * `hub.challenge` (GET) faz parte do protocolo: a Meta só passa a entregar eventos
 * depois que o endpoint devolve o desafio **em texto puro** — não JSON, não
 * `{data:...}`. Envelopar quebra a verificação com uma mensagem inútil no dashboard.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { TEXTO_MENSAGEM_INDISPONIVEL } from "@/lib/channels/mensagem-indisponivel";

import { parseMetaInboundContact } from "@/lib/channels/meta/contact-card";
import type { SharedContact } from "@/lib/messaging/contact-card";
import type { MetaWebhookEnvelope } from "./envelope";

/** Assinatura da Meta: `sha256=<hex>` no header `X-Hub-Signature-256`. */
/**
 * A instalação consegue RECEBER pelo canal oficial? — as duas metades.
 *
 * São dois segredos com papéis diferentes, e conferir só um produz o pior tipo
 * de tela: a que diz "pronto" sobre algo que não funciona.
 *
 *   META_WEBHOOK_VERIFY_TOKEN → responde o handshake GET, em que a Meta valida
 *                               o endereço. Sem ele o webhook nem é aceito.
 *   META_APP_SECRET           → valida a ASSINATURA de cada mensagem que chega
 *                               (`verifyMetaSignature`, logo abaixo). Sem ele,
 *                               o handshake passa e TODO POST assinado morre em
 *                               401 `invalid_signature` — o número envia e
 *                               nunca recebe, sem erro em lugar nenhum.
 *
 * Nenhum dos dois é escrito pelo `install.sh` (`git grep 'META_' -- '*.sh'`
 * devolve vazio): numa instalação recém-feita os dois estão ausentes, que é
 * exatamente quando o aviso precisa aparecer.
 *
 * `.trim() !== ""` e não `Boolean()`: o contrato do `.env` deste projeto é que
 * vazio é ausente — o template gera `CHAVE=` e é assim que `preenchida()` em
 * `lib/instalacao/ambiente.ts:61` já decide.
 */
// O mesmo tipo que `lib/instalacao/ambiente.ts` usa para ler `.env`:
// `NodeJS.ProcessEnv` exige `NODE_ENV` e obrigaria todo teste a montá-lo.
export function metaPodeReceber(
  source: Record<string, string | undefined> = process.env,
): boolean {
  const cheia = (nome: string): boolean => (source[nome] ?? "").trim() !== "";
  return cheia("META_WEBHOOK_VERIFY_TOKEN") && cheia("META_APP_SECRET");
}

export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader || !appSecret) return false;
  const [algo, received] = signatureHeader.split("=");
  if (algo !== "sha256" || !received) return false;

  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  // timingSafeEqual estoura se os tamanhos diferem — comparar antes evita
  // transformar assinatura malformada em exceção 500.
  if (received.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(received, "hex"), Buffer.from(expected, "hex"));
}

/** Resposta do handshake de verificação (GET). `null` = recusar com 403. */
export function verificationChallenge(
  params: URLSearchParams,
  expectedVerifyToken: string,
): string | null {
  if (params.get("hub.mode") !== "subscribe") return null;
  if (!expectedVerifyToken) return null;
  if (params.get("hub.verify_token") !== expectedVerifyToken) return null;
  return params.get("hub.challenge");
}

/** Um template mudou de estado na Meta — o evento que a Fase 3a persegue. */
export interface TemplateStatusEvent {
  kind: "template_status";
  wabaId: string;
  templateName: string;
  templateLanguage: string;
  event: string;
  reason: string | null;
}

/**
 * Mensagem ENVIADA PELO CONTATO. A metade que faltava do canal: sem ela o oficial
 * é um megafone — o cliente responde e nada chega, nenhum lead se move, o agente não
 * acorda, e a janela de 24h (que deriva de `last_inbound_at`) nunca abre.
 */
export interface InboundMessageEvent {
  kind: "inbound_message";
  wabaId: string;
  /** Qual número NOSSO recebeu — é o que amarra a mensagem à sessão certa. */
  phoneNumberId: string;
  /** `wamid` — a chave de idempotência. A Meta re-entrega o que não recebe 2xx. */
  externalId: string;
  /**
   * `wa_id` do contato. **Pode vir sem o nono dígito** em celular brasileiro
   * (medido: 553198966398 para quem recebemos como 5531998966398) — quem resolve o
   * contato TEM de usar `phoneLookupVariants`, senão duplica a pessoa.
   */
  from: string;
  profileName: string | null;
  sentAt: Date;
  /** `text` | `audio` | `image` | `video` | `document` | `sticker` | `contact` | … */
  type: string;
  text: string | null;
  /** Preenchido quando `type === "contact"` (cartão compartilhado). */
  sharedContact?: SharedContact | null;
  media: {
    id: string;
    /** A Meta manda URL pronta, com `ext=` de expiração — baixe na hora, não guarde. */
    url: string | null;
    mime: string | null;
    /** Nota de voz de verdade (não anexo de áudio). */
    voice: boolean;
  } | null;
  /**
   * `messages[].referral` cru — vem na mensagem que o app do cliente manda ao
   * clicar num anúncio "Clique para o WhatsApp". Repassado sem interpretar: a
   * leitura é de `extrairAtribuicaoMeta`. Opcional porque só a ingestão o lê.
   */
  referral?: unknown;
  /**
   * Reação (`type === "reaction"`): o `wamid` da mensagem que recebeu o emoji. O emoji vai em `text`; `""` é
   * a reação desfeita. Sem os dois a agente recebia uma mensagem vazia (medido 26/11–02/12: 80 de 98 sem resposta).
   */
  reactedToExternalId?: string | null;
  /**
   * A cliente respondeu a um balão (`messages[].context.id`): o `wamid` dele. Sem isto a citação se perdia na
   * entrada — medido 27/11–04/12: nenhuma das mensagens recebidas no número oficial chegou com o fio.
   */
  repliedToExternalId?: string | null;
}

/** Status de entrega de uma mensagem que ENVIAMOS (sent/delivered/read/failed). */
export interface MessageStatusEvent {
  kind: "message_status";
  wabaId: string;
  externalId: string;
  status: string;
  recipient: string | null;
  errorCode: number | null;
  errorTitle: string | null;
  /**
   * O que a Meta diz sobre a cobrança DESTA mensagem (`statuses[].pricing`), sem
   * interpretar. `null` quando o status não traz o bloco — ele vem em `sent` e
   * `delivered`, não em `read`. Opcional só para os chamadores que montam o
   * evento à mão; o parser sempre preenche.
   */
  cobranca?: CobrancaDaMensagem | null;
}

/** `statuses[].pricing` da Cloud API: cobrada ou não, categoria e regra aplicada. */
export interface CobrancaDaMensagem {
  cobrada: boolean;
  categoria: string | null;
  tipo: string | null;
}

/**
 * Mensagem que o NEGÓCIO mandou pelo aplicativo WhatsApp Business do celular —
 * só existe em número em COEXISTÊNCIA (o mesmo número no aplicativo e na API).
 *
 * Chega num campo próprio (`smb_message_echoes`), não em `messages`. Sem ela o
 * histórico fica pela metade e, pior, o agente segue respondendo por cima de
 * quem está atendendo à mão pelo celular.
 */
export interface OutboundEchoEvent extends Omit<InboundMessageEvent, "kind" | "from" | "profileName" | "referral"> {
  kind: "outbound_echo";
  /** `wa_id` do CONTATO — quem recebeu. Mesma ressalva do nono dígito de `from`. */
  to: string;
}

/**
 * A agenda do aplicativo WhatsApp Business de um número em COEXISTÊNCIA
 * (`smb_app_state_sync`). Chega uma vez, em lote, depois que o CRM pede a
 * sincronização logo após a conexão, e de novo a cada contato que o negócio
 * salva, edita ou apaga no celular.
 */
export interface ContactSyncEvent {
  kind: "contact_sync";
  wabaId: string;
  phoneNumberId: string;
  contatos: {
    /** `wa_id` do contato, só dígitos — mesma ressalva do nono dígito de `from`. */
    telefone: string;
    /** Como o negócio salvou o contato no celular. Ausente quando foi apagado. */
    nome: string | null;
    /** `add` cobre criar e editar; `remove` é apagar da agenda do celular. */
    acao: "add" | "remove";
  }[];
}

/**
 * O que aconteceu com a CONTA do WhatsApp do cliente (`account_update`). Só os
 * eventos que mudam se o número ainda fala por este app:
 *
 *   - `PARTNER_REMOVED`: o cliente desfez o acesso deste app (pelo celular, em
 *     coexistência, ou no portfólio dele), ou a Meta desligou por inatividade;
 *   - `ACCOUNT_OFFBOARDED`: o número saiu por troca de aparelho ou novo registro;
 *   - `ACCOUNT_RECONNECTED`: voltou depois de um dos dois acima.
 */
export interface AccountUpdateEvent {
  kind: "account_update";
  wabaId: string;
  evento: "PARTNER_REMOVED" | "ACCOUNT_OFFBOARDED" | "ACCOUNT_RECONNECTED";
  /** `disconnection_info.reason`, quando a Meta manda (só em coexistência). */
  motivo: string | null;
  /** `SYSTEM` (inatividade, regra da Meta) ou `USER` (o cliente desconectou). */
  iniciadoPor: string | null;
}

/**
 * O HISTÓRICO do aplicativo do celular, num número em COEXISTÊNCIA (`history`).
 *
 * Chega uma vez, em pedaços, depois que o CRM pede logo após a conexão: até 180
 * dias de conversa, agrupados por contato (`threads`). São mensagens que JÁ
 * aconteceram — quem as grava é `ingestMetaHistorico`, que não as trata como
 * entrada.
 *
 * `recusa` = o negócio escolheu, na janela da Meta, não compartilhar o histórico
 * (código 2593109). Não vem conversa nenhuma, e nem virá.
 */
export interface HistorySyncEvent {
  kind: "history_sync";
  wabaId: string;
  phoneNumberId: string;
  /** 0 = último dia, 1 = até 90 dias, 2 = até 180 dias. */
  fase: number | null;
  /** Percentual da fase já entregue, segundo a Meta. */
  progresso: number | null;
  conversas: { contato: string; mensagens: MensagemDoHistorico[] }[];
  recusa: { codigo: number | null; titulo: string | null } | null;
}

export interface MensagemDoHistorico {
  externalId: string;
  /** Quem falou: o contato (`inbound`) ou o negócio pelo celular (`outbound`). */
  direcao: "inbound" | "outbound";
  sentAt: Date;
  /** Já no vocabulário do CHECK de `messages.type`. */
  type: string;
  text: string | null;
  mime: string | null;
  /** Ponteiro da mídia na Meta, guardado em `metadata`; o arquivo não é baixado. */
  mediaId: string | null;
  /** Já no vocabulário do CHECK de `messages.status`. */
  status: string;
}

/** Tipos da Meta que têm coluna própria no CRM; o resto vira nota `system`. */
const TIPOS_DO_HISTORICO = new Set(["text", "image", "video", "audio", "document", "sticker", "location", "reaction"]);

/** `history_context.status` → `messages.status`. Sem leitura, `sent`. */
const STATUS_DO_HISTORICO: Record<string, string> = {
  DELIVERED: "delivered",
  READ: "read",
  PLAYED: "read",
  ERROR: "failed",
};

function lerMensagemDoHistorico(raw: Record<string, unknown>, contato: string): MensagemDoHistorico | null {
  const id = str(raw.id);
  const from = str(raw.from)?.replace(/\D/g, "") ?? null;
  const quando = Number(str(raw.timestamp) ?? "");
  if (!id || !from || !Number.isFinite(quando) || quando <= 0) return null;

  // A conversa é do CONTATO (`threads[].id`); quem não é ele é o negócio.
  const direcao = from === contato ? "inbound" : "outbound";
  const tipoMeta = str(raw.type) ?? "unknown";
  const corpo = (raw[tipoMeta] ?? {}) as Record<string, unknown>;
  const toque = textoDoToque(raw);

  let type: string;
  let text: string | null;
  if (toque !== null) {
    type = "text";
    text = toque;
  } else if (tipoMeta === "contacts") {
    type = "contact";
    text = parseMetaInboundContact(raw)?.name ?? null;
  } else if (TIPOS_DO_HISTORICO.has(tipoMeta)) {
    type = tipoMeta;
    text =
      tipoMeta === "text"
        ? str(corpo.body)
        : tipoMeta === "reaction"
          ? str(corpo.emoji)
          : tipoMeta === "location"
            ? [str(corpo.name), str(corpo.address)].filter(Boolean).join(" · ") || null
            : str(corpo.caption);
  } else {
    // `media_placeholder`, `unsupported`, `errors`…: a conversa fica legível sem
    // inventar conteúdo.
    type = "system";
    text = `Mensagem do celular sem conteúdo no histórico (${tipoMeta})`;
  }

  const contexto = (raw.history_context ?? {}) as Record<string, unknown>;
  const statusMeta = str(contexto.status)?.toUpperCase() ?? "";
  return {
    externalId: id,
    direcao,
    sentAt: new Date(quando * 1000),
    type,
    text,
    mime: str(corpo.mime_type),
    mediaId: type !== "system" ? str(corpo.id) : null,
    status: direcao === "inbound" ? "delivered" : (STATUS_DO_HISTORICO[statusMeta] ?? "sent"),
  };
}

function numero(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

const EVENTOS_DE_CONTA = new Set<AccountUpdateEvent["evento"]>([
  "PARTNER_REMOVED",
  "ACCOUNT_OFFBOARDED",
  "ACCOUNT_RECONNECTED",
]);

export type MetaWebhookEvent =
  | TemplateStatusEvent
  | MessageStatusEvent
  | InboundMessageEvent
  | OutboundEchoEvent
  | ContactSyncEvent
  | HistorySyncEvent
  | AccountUpdateEvent;

/**
 * O formato do fio mora em `./envelope.ts`, onde é um schema Zod — e o tipo
 * NASCE dele (`z.infer`). Aqui era um `interface` escrita à mão, que o
 * `JSON.parse ... as` da rota prometia sem nunca conferir.
 */
export type { MetaWebhookEnvelope } from "./envelope";

/**
 * A Meta manda `rejected_reason: "NONE"` em template APROVADO (medido contra a WABA
 * real). Guardar o literal faz a tela anunciar um motivo de recusa que não existe.
 *
 * Mora aqui, no módulo puro, porque tem DOIS escritores da mesma coluna — o sync e
 * este webhook. Na prova ao vivo o webhook gravou `"NONE"` enquanto o sync gravava
 * `null`: a mesma linha ficava com convenções diferentes dependendo de quem a
 * tocou por último. Regra duplicada é regra que diverge.
 */
export function normalizeRejectedReason(v: unknown): string | null {
  const s = typeof v === "string" && v.length > 0 ? v : null;
  return s === null || s.toUpperCase() === "NONE" ? null : s;
}

/** Só vale com `billable` booleano: sem ele não há o que afirmar sobre a cobrança. */
function lerCobranca(v: unknown): CobrancaDaMensagem | null {
  if (typeof v !== "object" || v === null) return null;
  const p = v as Record<string, unknown>;
  if (typeof p.billable !== "boolean") return null;
  return { cobrada: p.billable, categoria: str(p.category), tipo: str(p.type) };
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

/**
 * O que a pessoa TOCOU, como texto. `null` = a mensagem não é um toque.
 *
 * Toque em botão de resposta chega como `interactive.button_reply`; em item de lista, como
 * `interactive.list_reply`; em botão de modelo aprovado, como `button`. Nenhum dos três traz
 * `text` — e sem esta leitura o toque entrava como mensagem VAZIA de um tipo que ninguém lê: o
 * agente não via a resposta e a pessoa ficava falando sozinha depois de responder.
 *
 * Vira texto, com o título do botão, de propósito: é o que a pessoa leu e escolheu, e assim toda
 * regra que já entende texto (descadastro, pedido de humano, o próprio agente) vale para o toque.
 */
export function textoDoToque(raw: Record<string, unknown>): string | null {
  const tipo = str(raw.type);
  if (tipo === "interactive") {
    const i = (raw.interactive ?? {}) as Record<string, unknown>;
    const resposta = (i.button_reply ?? i.list_reply ?? {}) as Record<string, unknown>;
    return str(resposta.title);
  }
  if (tipo === "button") return str(((raw.button ?? {}) as Record<string, unknown>).text);
  return null;
}

/**
 * Extrai os eventos que nos interessam. **Evento desconhecido é IGNORADO, não erro** —
 * a Meta re-entrega tudo que não recebe 2xx, então devolver falha para um evento que
 * não nos interessa vira auto-DDoS: ela re-tenta o mesmo payload em backoff por horas.
 */
export function parseMetaWebhook(envelope: MetaWebhookEnvelope): MetaWebhookEvent[] {
  const out: MetaWebhookEvent[] = [];
  if (envelope?.object !== "whatsapp_business_account") return out;

  for (const entry of envelope.entry ?? []) {
    const wabaId = str(entry.id) ?? "";
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};

      if (change.field === "message_template_status_update") {
        const name = str(v.message_template_name);
        const language = str(v.message_template_language);
        if (!name || !language) continue; // payload capenga não vira linha meia-boca
        out.push({
          kind: "template_status",
          wabaId,
          templateName: name,
          templateLanguage: language,
          event: str(v.event) ?? "UNKNOWN",
          reason: normalizeRejectedReason(v.reason),
        });
        continue;
      }

      // Mensagens RECEBIDAS. Vem no mesmo `field: "messages"` das entregas — o que
      // separa é `messages[]` (do contato) vs `statuses[]` (das nossas). Tratar os
      // dois no mesmo `if` faria um mascarar o outro quando ambos vêm juntos.
      if (change.field === "messages" && Array.isArray(v.messages)) {
        const meta = (v.metadata ?? {}) as Record<string, unknown>;
        const contatos = Array.isArray(v.contacts) ? (v.contacts as Record<string, unknown>[]) : [];
        for (const raw of v.messages as Record<string, unknown>[]) {
          const id = str(raw.id);
          const from = str(raw.from);
          if (!id || !from) continue; // payload capenga não vira linha meia-boca

          const perfil = contatos.find((c) => str(c.wa_id) === from);
          const tipo = str(raw.type) ?? "unknown";
          const corpoMidia = tipo !== "contacts" ? (raw[tipo] as Record<string, unknown> | undefined) : undefined;
          const sharedContact = tipo === "contacts" ? parseMetaInboundContact(raw) : null;
          const toque = textoDoToque(raw);
          const tipoCrm = toque !== null ? "text" : tipo === "contacts" ? "contact" : tipo;

          out.push({
            kind: "inbound_message",
            wabaId,
            phoneNumberId: str(meta.phone_number_id) ?? "",
            externalId: id,
            from,
            profileName: str((perfil?.profile as Record<string, unknown> | undefined)?.name),
            // A Meta manda epoch em SEGUNDOS, string. Passar direto ao Date daria 1970.
            sentAt: new Date(Number(str(raw.timestamp) ?? "0") * 1000),
            type: tipoCrm,
            text:
              toque ??
              (tipoCrm === "text"
                ? str((raw.text as Record<string, unknown>)?.body)
                : tipo === "reaction"
                  ? (typeof corpoMidia?.emoji === "string" ? corpoMidia.emoji : null)
                  : tipo === "unsupported"
                  ? TEXTO_MENSAGEM_INDISPONIVEL
                  : sharedContact?.name ?? null),
            ...(sharedContact ? { sharedContact } : {}),
            media:
              corpoMidia && str(corpoMidia.id)
                ? {
                    id: str(corpoMidia.id)!,
                    url: str(corpoMidia.url),
                    mime: str(corpoMidia.mime_type),
                    voice: corpoMidia.voice === true,
                  }
                : null,
            referral: raw.referral ?? null,
            ...(tipo === "reaction" ? { reactedToExternalId: str(corpoMidia?.message_id) } : {}),
            ...(tipo !== "reaction" && str((raw.context as Record<string, unknown> | undefined)?.id)
              ? { repliedToExternalId: str((raw.context as Record<string, unknown>).id) }
              : {}),
          });
        }
        continue;
      }

      // O que o negócio mandou pelo APLICATIVO do celular (coexistência). O
      // formato de cada item é o de `messages[]`, com `to` no lugar de quem recebe.
      if (change.field === "smb_message_echoes" && Array.isArray(v.message_echoes)) {
        const meta = (v.metadata ?? {}) as Record<string, unknown>;
        for (const raw of v.message_echoes as Record<string, unknown>[]) {
          const id = str(raw.id);
          const to = str(raw.to);
          if (!id || !to) continue;

          const tipo = str(raw.type) ?? "unknown";
          const corpoMidia = tipo !== "contacts" ? (raw[tipo] as Record<string, unknown> | undefined) : undefined;
          const sharedContact = tipo === "contacts" ? parseMetaInboundContact(raw) : null;
          const tipoCrm = tipo === "contacts" ? "contact" : tipo;

          out.push({
            kind: "outbound_echo",
            wabaId,
            phoneNumberId: str(meta.phone_number_id) ?? "",
            externalId: id,
            to,
            sentAt: new Date(Number(str(raw.timestamp) ?? "0") * 1000),
            type: tipoCrm,
            text:
              tipoCrm === "text"
                ? str((raw.text as Record<string, unknown>)?.body)
                : sharedContact?.name ?? null,
            ...(sharedContact ? { sharedContact } : {}),
            media:
              corpoMidia && str(corpoMidia.id)
                ? {
                    id: str(corpoMidia.id)!,
                    url: str(corpoMidia.url),
                    mime: str(corpoMidia.mime_type),
                    voice: corpoMidia.voice === true,
                  }
                : null,
          });
        }
        continue;
      }

      if (change.field === "smb_app_state_sync" && Array.isArray(v.state_sync)) {
        const meta = (v.metadata ?? {}) as Record<string, unknown>;
        const contatos: ContactSyncEvent["contatos"] = [];
        for (const raw of v.state_sync as Record<string, unknown>[]) {
          if (str(raw.type) !== "contact") continue;
          const c = (raw.contact ?? {}) as Record<string, unknown>;
          const telefone = str(c.phone_number)?.replace(/\D/g, "") ?? "";
          const acao = str(raw.action);
          if (telefone === "" || (acao !== "add" && acao !== "remove")) continue;
          contatos.push({ telefone, nome: str(c.full_name) ?? str(c.first_name), acao });
        }
        if (contatos.length > 0) {
          out.push({ kind: "contact_sync", wabaId, phoneNumberId: str(meta.phone_number_id) ?? "", contatos });
        }
        continue;
      }

      if (change.field === "history" && Array.isArray(v.history)) {
        const meta = (v.metadata ?? {}) as Record<string, unknown>;
        const phoneNumberId = str(meta.phone_number_id) ?? "";
        for (const pedaco of v.history as Record<string, unknown>[]) {
          const erros = Array.isArray(pedaco.errors) ? (pedaco.errors as Record<string, unknown>[]) : [];
          if (erros.length > 0) {
            out.push({
              kind: "history_sync",
              wabaId,
              phoneNumberId,
              fase: null,
              progresso: null,
              conversas: [],
              recusa: { codigo: numero(erros[0]?.code), titulo: str(erros[0]?.title) },
            });
            continue;
          }
          const info = (pedaco.metadata ?? {}) as Record<string, unknown>;
          const conversas: HistorySyncEvent["conversas"] = [];
          for (const fio of (Array.isArray(pedaco.threads) ? pedaco.threads : []) as Record<string, unknown>[]) {
            const contato = str(fio.id)?.replace(/\D/g, "") ?? "";
            if (contato === "") continue;
            const mensagens = ((Array.isArray(fio.messages) ? fio.messages : []) as Record<string, unknown>[])
              .map((m) => lerMensagemDoHistorico(m, contato))
              .filter((m): m is MensagemDoHistorico => m !== null);
            if (mensagens.length > 0) conversas.push({ contato, mensagens });
          }
          out.push({
            kind: "history_sync",
            wabaId,
            phoneNumberId,
            fase: numero(info.phase),
            progresso: numero(info.progress),
            conversas,
            recusa: null,
          });
        }
        continue;
      }

      if (change.field === "account_update") {
        const evento = str(v.event);
        if (!evento || !EVENTOS_DE_CONTA.has(evento as AccountUpdateEvent["evento"])) continue;
        // `PARTNER_REMOVED` traz a conta em `waba_info`; os outros dois, só no `entry.id`.
        const info = (v.waba_info ?? {}) as Record<string, unknown>;
        const desligamento = (v.disconnection_info ?? {}) as Record<string, unknown>;
        out.push({
          kind: "account_update",
          wabaId: str(info.waba_id) ?? wabaId,
          evento: evento as AccountUpdateEvent["evento"],
          motivo: str(desligamento.reason),
          iniciadoPor: str(desligamento.initiated_by),
        });
        continue;
      }

      if (change.field === "messages" && Array.isArray(v.statuses)) {
        for (const raw of v.statuses as Record<string, unknown>[]) {
          const id = str(raw.id);
          if (!id) continue;
          const errors = Array.isArray(raw.errors)
            ? (raw.errors as Record<string, unknown>[])
            : [];
          const first = errors[0] ?? {};
          out.push({
            kind: "message_status",
            wabaId,
            externalId: id,
            status: str(raw.status) ?? "unknown",
            recipient: str(raw.recipient_id),
            errorCode: typeof first.code === "number" ? first.code : null,
            errorTitle: str(first.title),
            cobranca: lerCobranca(raw.pricing),
          });
        }
      }
      // Qualquer outro `field` cai fora de propósito — ver o comentário acima.
    }
  }
  return out;
}
