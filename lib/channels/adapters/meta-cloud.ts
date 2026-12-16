/**
 * Adapter da WhatsApp Cloud API — o transporte do canal oficial.
 *
 * Burro de propósito, como o irmão não-oficial: traduz formato e nada mais. Se
 * aparecer aqui um `if` sobre janela de 24h, cap diário ou horário, o desenho vazou —
 * essas regras vivem na cadeia `before_send` (doutrina `restricao-de-canal.md`).
 *
 * ─── Três diferenças que mordem quem copia o adapter do outro canal ──────────
 *
 * 1. **Não existe "sessão".** O outro canal endereça por `sessionRef` (um nome de
 *    sessão); aqui o `sessionRef` é o `phone_number_id`, e ele entra na URL, não no
 *    corpo. Mandar no corpo devolve 400 sem explicar.
 *
 * 2. **Destinatário é E.164 em DÍGITOS, sem `+` e sem sufixo.** Nada de `@c.us`. Um
 *    `+` sobrevivente vira `(#131009) Parameter value is not valid`.
 *
 * 3. **Áudio vira nota de voz só com `voice: true`.** Medido na doc oficial: sem a
 *    flag, um `.ogg/opus` chega como anexo de música, com ícone de nota musical em vez
 *    da bolha de voz. E a Meta **não converte** — quem manda mp3 com `voice:true` erra;
 *    o outro canal converte por nós, este não.
 */
import { graphVersion } from "@/lib/graph-version";
import { createAdminClient } from "@/lib/supabase/admin";
import { metaContactsPayload } from "@/lib/channels/meta/contact-card";
import { resolveMetaCreds } from "../meta/credentials";
import type {
  ChannelAdapter,
  ChannelHealth,
  ChannelTenantScope,
  OutboundEnvelope,
  RecipientInput,
} from "../types";

/** Só dígitos. `+55 (31) 99896-6398` → `5531998966398`. */
export function toE164Digits(raw: string): string {
  return raw.replace(/\D/g, "");
}

/**
 * Credencial do ambiente — o caminho de instalação de número único.
 *
 * O env continua sendo LIDO (`resolveMetaCreds`, que o `send` chama como
 * fallback depois da sessão), mas ele já não é quem decide se o canal está
 * configurado: essa pergunta não tem resposta síncrona honesta — ver
 * `isConfigured`.
 */
import { metaCredsFromEnv } from "../meta/credentials";
export { metaCredsFromEnv as getMetaCreds };

/** Quanto o envio espera a Meta responder antes de desistir. */
const TETO_DO_ENVIO_MS = 30_000;
/** Duas repetições, com a espera de cada uma. Só nos casos em que a mensagem comprovadamente NÃO saiu. */
const ESPERAS_ENTRE_TENTATIVAS_MS = [600, 1800] as const;

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Códigos de rede em que a conexão nem chegou a ser aberta: o pedido não saiu daqui. */
const NAO_CONECTOU = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ENETUNREACH", "EHOSTUNREACH"]);

/**
 * A FALHA ACONTECEU ANTES DE O PEDIDO SAIR — o único caso de rede em que repetir é seguro.
 *
 * `fetch failed` cobre duas situações opostas: a conexão que não abriu (DNS, recusa, tempo de
 * conexão) e a conexão que caiu DEPOIS de o pedido ir (`ECONNRESET`, soquete fechado, tempo de
 * resposta). Na segunda a Meta pode ter recebido e enviado; repetir mandaria a mesma mensagem
 * duas vezes ao cliente, e envio em dobro é pior que envio perdido. Por isso só a primeira repete.
 * Medido em 09/10/2026: seis respostas da IA viraram falha por `fetch failed` numa tarde.
 */
export function falhaAntesDeSair(err: unknown): boolean {
  const causa = (err as { cause?: { code?: unknown } } | null)?.cause;
  return typeof causa?.code === "string" && NAO_CONECTOU.has(causa.code);
}

/**
 * RECUSA PASSAGEIRA: a Meta respondeu com erro, então a mensagem NÃO foi enviada, e o código é dos
 * que ela mesma manda tentar de novo — 2 (serviço temporariamente indisponível), 131000 (algo deu
 * errado, genérico) e 131016 (serviço indisponível). Erro de parâmetro, de janela ou de política
 * não entra: repetir não muda a resposta.
 */
export function recusaPassageiraDaMeta(codigo: number | undefined): boolean {
  return codigo === 2 || codigo === 131000 || codigo === 131016;
}

/**
 * `kind: "contact"` → objeto `contacts` da Cloud API.
 *
 * Exportada (e a de mídia também) porque o canal Datafy fala o MESMO dialeto:
 * duas cópias garantiriam que a primeira correção de mídia faltasse num lado.
 */
export function contactPayload(env: OutboundEnvelope): Record<string, unknown> | null {
  if (env.kind !== "contact" || !env.contact) return null;
  return {
    type: "contacts",
    contacts: metaContactsPayload(env.contact.fullName, env.contact.phoneNumber),
  };
}

/** `kind` do envelope → objeto de mídia da Cloud API. */
/**
 * Texto com botões de resposta. `null` = este envio não é um (sem botões, sem corpo, ou não é texto).
 *
 * O corpo de uma mensagem interativa tem teto próprio (1.024), menor que o do texto livre: acima
 * dele o envio sai como texto comum — perder os botões é melhor que a plataforma recusar a mensagem.
 */
export function buttonsPayload(env: OutboundEnvelope): Record<string, unknown> | null {
  const botoes = env.replyButtons ?? [];
  const corpo = env.body ?? "";
  if (env.kind !== "text" || botoes.length === 0 || corpo.trim() === "" || corpo.length > 1024) return null;
  return {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: corpo },
      action: { buttons: botoes.map((b) => ({ type: "reply", reply: { id: b.id, title: b.title } })) },
    },
  };
}

/**
 * O aviso de pago de um cartão Pix (`order_status`): pagamento `captured` e pedido `completed`, que é final — depois
 * de pago, nada de `pending`/`failed`, que tirariam o rótulo "pago". `null` = este envio não é um.
 */
export function statusDoPedidoPayload(env: OutboundEnvelope, agora: Date = new Date()): Record<string, unknown> | null {
  const s = env.statusDoPedido;
  const corpo = env.body ?? "";
  if (!s || env.kind !== "text" || corpo.trim() === "" || corpo.length > 1024) return null;
  return {
    type: "interactive",
    interactive: {
      type: "order_status",
      body: { text: corpo },
      action: {
        name: "review_order",
        // `timestamp` (segundos) do pagamento, como no exemplo da Meta para pedidos no Brasil.
        parameters: {
          reference_id: s.referencia,
          order: { status: "completed" },
          payment: { status: "captured", timestamp: Math.floor(agora.getTime() / 1000) },
        },
      },
    },
  };
}

/**
 * A cobrança como cartão de pagamento nativo (`order_details` com `pix_dynamic_code`, "Pagamentos com Pix fora do
 * site"). `null` = este envio não é um. O texto do balão vai como corpo do cartão (teto 1.024, como o dos botões).
 */
export function pedidoPixPayload(env: OutboundEnvelope): Record<string, unknown> | null {
  const p = env.pedidoPix;
  const corpo = env.body ?? "";
  if (!p || env.kind !== "text" || corpo.trim() === "" || corpo.length > 1024) return null;
  const valor = { value: p.valorCentavos, offset: 100 };
  return {
    type: "interactive",
    interactive: {
      type: "order_details",
      body: { text: corpo },
      action: {
        name: "review_and_pay",
        parameters: {
          reference_id: p.referencia,
          type: "digital-goods",
          payment_type: "br",
          payment_settings: [
            { type: "pix_dynamic_code", pix_dynamic_code: { code: p.codigo, merchant_name: p.titular, key: p.chave, key_type: p.tipoChave } },
          ],
          currency: "BRL",
          total_amount: valor,
          order: {
            status: "pending",
            items: [{ retailer_id: p.referencia, name: p.produto.slice(0, 60), amount: valor, quantity: 1 }],
            subtotal: valor,
          },
        },
      },
    },
  };
}

/**
 * `mediaId` = o arquivo já subido para a Meta (`subirMidiaNaMeta`): ela não precisa vir buscá-lo. Sem ele, `link`
 * (o caminho do canal parceiro, que fala o mesmo dialeto).
 */
export function mediaPayload(env: OutboundEnvelope, mediaId?: string | null): Record<string, unknown> | null {
  if (!env.media) return null;
  const ref: Record<string, string> = mediaId ? { id: mediaId } : { link: env.media.url };
  const caption = env.media.caption ?? undefined;

  switch (env.kind) {
    case "image":
      return { type: "image", image: { ...ref, ...(caption ? { caption } : {}) } };
    case "video":
      return { type: "video", video: { ...ref, ...(caption ? { caption } : {}) } };
    case "audio":
      // `voice: true` é o que faz virar BOLHA DE VOZ. Sem ele, anexo de música.
      // Exige ogg/opus — a Meta não converte, diferente do outro canal.
      // Sem `voice`, a Cloud API entrega como ARQUIVO de áudio (o "enviar como
      // áudio gravado?" desligado do construtor de fluxo).
      if (env.media.asFile) return { type: "audio", audio: { ...ref } };
      return { type: "audio", audio: { ...ref, voice: true } };
    case "sticker":
      // Figurinha de verdade na Cloud API: só `link` (.webp), sem legenda — o
      // objeto `sticker` não tem `caption`. Sem este caso ela caía no `default`
      // e chegava como DOCUMENTO anexado.
      return { type: "sticker", sticker: { ...ref } };
    default:
      return {
        type: "document",
        document: {
          ...ref,
          ...(env.media.filename ? { filename: env.media.filename } : {}),
          ...(caption ? { caption } : {}),
        },
      };
  }
}

export const metaCloudAdapter: ChannelAdapter = {
  provider: "meta_cloud",

  resolveRecipient(input: RecipientInput): string | null {
    // Grupos: a API de grupos da Cloud é recente e não faz parte deste seam ainda.
    // Devolver null é honesto — o chamador grava `missing_phone_number` em vez de
    // montar um endereço que a Meta recusaria.
    if (input.isGroup) return null;
    if (!input.phoneNumber) return null;
    const digits = toE164Digits(input.phoneNumber);
    return digits.length > 0 ? digits : null;
  },

  /**
   * SEMPRE `true`, e isso não é preguiça: para este canal a pergunta não tem
   * resposta síncrona honesta.
   *
   * A credencial vive na SESSÃO (a tela de "Conectar canal oficial" grava
   * `meta_token_encrypted` desde a 0118), e `isConfigured` é síncrono — não
   * consulta o banco. Olhar só o env respondia "não configurado" para toda
   * instalação que conectou pela tela: o handler gravava `queued` com
   * `queued_reason: meta_not_configured` sem NUNCA chamar `send`, e a mensagem
   * ficava parada no inbox, sem erro, com o canal conectado e funcionando
   * (issue #674). O canal intermediado pagou o mesmo defeito antes e resolveu
   * assim — ver `adapters/zernio.ts`, que adotou este contrato primeiro.
   *
   * O custo de responder `true` é que `send` precisa ser quem desiste — e ele
   * LANÇA `meta_not_configured` em vez de devolver `{externalId: null}`, para o
   * handler gravar `queued` com o motivo em vez de um `sent` sem id, que diria
   * "enviado" para algo que nunca saiu. O fallback de ambiente para instalações
   * legadas segue vivo DENTRO do `send` (`resolveMetaCreds`): sessão primeiro,
   * env depois.
   */
  isConfigured(): boolean {
    // Quem decide é `send()`, que pode consultar o banco. Ver o comentário.
    return true;
  },

  /**
   * Pergunta à plataforma se o número ainda responde.
   *
   * Sem este método o cron de saúde PULAVA a sessão (`if (!adapter.checkHealth)
   * continue`), sem log e sem contador: token vencido, número suspenso ou
   * permissão removida viravam silêncio absoluto com a tela dizendo
   * "conectado". E este canal não tem sequer o empurrão que o intermediado tem
   * — `lib/channels/meta/webhook.ts` só trata `messages` e status de template,
   * não `account_update` nem `phone_number_quality_update`.
   *
   * Reusa a MESMA chamada da validação de credencial: `GET /{phone_number_id}`.
   * O `sessionRef` deste canal É o `phone_number_id` (ver `resolveSessionRef`),
   * então ele já é a chave da consulta.
   *
   * `error` no corpo com HTTP 200 é comportamento real da Graph API, por isso a
   * checagem olha os dois. Erro de rede devolve `reachable: false` sem status:
   * uma oscilação virando "canal caído" ensinaria o operador a ignorar o aviso.
   */
  async checkHealth(
    input: ChannelTenantScope & { sessionRef: string },
  ): Promise<ChannelHealth> {
    const creds = await resolveMetaCreds(createAdminClient(), {
      organizationId: input.organizationId,
      phoneNumberId: input.sessionRef,
    });
    if (!creds) return { reachable: false, status: null, detail: "sem_credencial_para_a_sessao" };

    const version = graphVersion();
    try {
      const res = await fetch(
        `https://graph.facebook.com/${version}/${input.sessionRef}?fields=display_phone_number,quality_rating,status,health_status`,
        {
          headers: { Authorization: `Bearer ${creds.token}` },
          // Teto de espera: um endpoint que pendura a conexão penduraria o cron
          // junto, e a varredura pararia para TODAS as sessões.
          signal: AbortSignal.timeout(15_000),
        },
      );
      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string; code?: number };
      } & NumeroNaMeta;

      if (res.status === 401 || res.status === 403) {
        return { reachable: true, status: "FAILED", detail: null };
      }
      if (!res.ok || body.error) {
        // A Graph devolve 400 com `error.code` para token vencido — que é falha
        // de credencial, não indisponibilidade. Tratar como "não sei" deixaria
        // justamente a falha calada sem aviso.
        return { reachable: true, status: "FAILED", detail: (body.error?.message ?? "").slice(0, 200) || null };
      }
      return saudeDoNumeroNaMeta(body);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "erro_desconhecido";
      return { reachable: false, status: null, detail: detail.slice(0, 200) };
    }
  },

  /**
   * "digitando…" no canal oficial.
   *
   * Diferença que morde quem copia o WAHA: aqui NÃO existe "presença" avulsa. A
   * Cloud API acende o indicador como apêndice do "lida" de uma mensagem que a
   * pessoa mandou (`status: "read"` + `message_id` + `typing_indicator`), e ele
   * dura até 25 s ou até a próxima mensagem nossa. Efeito colateral aceito e
   * desejável: a pessoa vê o "visto" azul quando a IA começa a responder.
   *
   * Sem `inboundExternalId` não há a que pendurar — silêncio, não erro. Lança se
   * a Meta recusa (quem chama engole: o indicador é decoração).
   */
  async signalTyping(input): Promise<void> {
    if (!input.inboundExternalId) return;
    const creds = await resolveMetaCreds(createAdminClient(), {
      organizationId: input.organizationId,
      phoneNumberId: input.sessionRef,
    });
    if (!creds) return;

    const res = await fetch(
      `https://graph.facebook.com/${creds.graphVersion}/${creds.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          status: "read",
          message_id: input.inboundExternalId,
          typing_indicator: { type: "text" },
        }),
        // Teto curto: este passo roda antes da 1ª bolha, com a pessoa esperando.
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        error?: { code?: number; message?: string };
      };
      throw new Error(`meta_${body.error?.code ?? res.status}: ${body.error?.message ?? "typing_indicator_recusado"}`);
    }
  },

  async react(input): Promise<{ externalId: string | null }> {
    const creds = await resolveMetaCreds(createAdminClient(), {
      organizationId: input.organizationId,
      phoneNumberId: input.sessionRef,
    });
    if (!creds) throw new Error("meta_not_configured: nenhuma credencial para esta sessão.");
    const res = await fetch(`https://graph.facebook.com/${creds.graphVersion}/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: input.recipient,
        type: "reaction",
        reaction: { message_id: input.messageExternalId, emoji: input.emoji },
      }),
      signal: AbortSignal.timeout(TETO_DO_ENVIO_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { code?: number; message?: string } };
    if (!res.ok || body.error) throw new Error(`meta_${body.error?.code ?? res.status}: ${body.error?.message ?? "reacao_recusada"}`);
    return { externalId: body.messages?.[0]?.id ?? null };
  },

  codes: {
    notConfigured: "meta_not_configured",
    sendFailed: "meta_error",
    unknownError: "meta_unknown",
  },

  async fetchInboundMedia(input): Promise<{ buffer: Buffer; mime: string }> {
    const creds = await resolveMetaCreds(createAdminClient(), {
      organizationId: input.organizationId,
      phoneNumberId: input.sessionRef,
    });
    if (!creds) {
      throw new Error("meta_not_configured: sem credencial para baixar a mídia.");
    }

    const prefix = "meta-media:";
    if (!input.url.startsWith(prefix)) {
      throw new Error("meta_media_invalid_ref: ponte não reconhecido.");
    }
    const mediaId = input.url.slice(prefix.length);
    if (!/^[A-Za-z0-9._~-]+$/.test(mediaId)) {
      throw new Error("meta_media_invalid_ref: media_id inválido.");
    }

    const headers = { Authorization: `Bearer ${creds.token}` };
    const lookup = await fetch(
      `https://graph.facebook.com/${creds.graphVersion}/${encodeURIComponent(mediaId)}`,
      { headers, signal: AbortSignal.timeout(15_000) },
    );
    const metadata = (await lookup.json().catch(() => ({}))) as {
      url?: string;
      mime_type?: string;
      error?: { code?: number; message?: string };
    };
    if (!lookup.ok || metadata.error || !metadata.url) {
      const detalhe = metadata.error?.message ?? lookup.statusText ?? "sem URL";
      throw new Error(
        `meta_media_lookup_failed: ${metadata.error?.code ?? lookup.status} ${detalhe}`.trim(),
      );
    }

    // ⚠️ ALLOWLIST DE HOST, e ela é fail-closed de propósito: a `url` vem da
    // resposta da Graph API, e seguir cegamente uma URL que chegou de fora é
    // SSRF — mesmo vindo de um endereço autenticado.
    //
    // O sufixo, e não o host exato. O `lookaside.fbsbx.com` é o que a
    // documentação da Meta cita, e era o que estava aqui; a leitura mais ampla
    // (inclusive implementações de referência) descreve a mídia saindo também de
    // hosts `*.fbcdn.net`. Não consegui MEDIR isso — não há conta Meta nesta
    // casa —, e essa incerteza decide a direção do erro: um host legítimo
    // recusado faz a mídia NUNCA chegar, com uma mensagem que parece problema de
    // segurança e manda quem opera investigar o lugar errado. Um sufixo da Meta
    // a mais não abre superfície nova.
    //
    // Se algum dia a lista precisar crescer de novo, cresça por SUFIXO de
    // domínio da Meta — nunca para host arbitrário, e nunca sem `https:`.
    const HOSTS_DE_MIDIA_DA_META = [".fbsbx.com", ".fbcdn.net"] as const;
    const mediaUrl = new URL(metadata.url);
    const hostPermitido = HOSTS_DE_MIDIA_DA_META.some(
      (sufixo) => mediaUrl.hostname === sufixo.slice(1) || mediaUrl.hostname.endsWith(sufixo),
    );
    if (mediaUrl.protocol !== "https:" || !hostPermitido) {
      throw new Error(
        `meta_media_lookup_failed: host de mídia inesperado (${mediaUrl.protocol}//${mediaUrl.hostname}).`,
      );
    }

    const download = await fetch(mediaUrl.toString(), {
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (!download.ok) {
      throw new Error(`meta_media_download_failed: ${download.status} ${download.statusText}`.trim());
    }

    const buffer = Buffer.from(await download.arrayBuffer());
    const mime =
      download.headers.get("content-type")?.split(";")[0]?.trim() ||
      metadata.mime_type ||
      input.hintMime ||
      "application/octet-stream";
    return { buffer, mime };
  },

  async send(envelope: OutboundEnvelope): Promise<{ externalId: string | null }> {
    // Sessão primeiro, env como fallback. O `sessionRef` do canal oficial É o
    // `phone_number_id` (ver `resolveSessionRef`), então ele é a chave da busca.
    const creds = await resolveMetaCreds(createAdminClient(), {
      organizationId: envelope.organizationId,
      phoneNumberId: envelope.sessionRef,
    });
    // LANÇA, não devolve null: com `isConfigured` sempre true, quem desiste é
    // este ponto — e `{externalId: null}` faria o handler gravar `sent` sem id,
    // dizendo "enviado" para algo que nunca saiu. O handler traduz o prefixo
    // `meta_not_configured` para `queued` com o motivo: credencial ausente é
    // canal ainda não conectado, não falha desta mensagem.
    if (!creds) {
      throw new Error(
        "meta_not_configured: nenhuma credencial para esta sessão (nem na sessão, nem no ambiente).",
      );
    }

    const corpo =
      contactPayload(envelope) ??
      mediaPayload(envelope, envelope.media ? await subirMidiaNaMeta(creds, envelope.media) : null) ??
      statusDoPedidoPayload(envelope) ??
      pedidoPixPayload(envelope) ??
      buttonsPayload(envelope) ??
      { type: "text", text: { body: envelope.body ?? "" } };
    try {
      return await postarNaMeta(creds, envelope, corpo);
    } catch (err) {
      // O cartão de pagamento é enfeite da cobrança, nunca condição: recusado (conta sem o recurso, código fora do
      // formato), a mesma cobrança sai como o texto de sempre — o corpo do balão já é ela inteira.
      if (corpo.type !== "interactive" || !envelope.pedidoPix || !/^meta_/.test(err instanceof Error ? err.message : "")) throw err;
      console.warn("[meta-cloud] cartão de pagamento recusado — a cobrança sai como texto", {
        organization_id: envelope.organizationId,
        erro: (err instanceof Error ? err.message : String(err)).slice(0, 160),
      });
      return await postarNaMeta(creds, { ...envelope, pedidoPix: undefined }, buttonsPayload(envelope) ?? { type: "text", text: { body: envelope.body ?? "" } });
    }
  },
};

async function postarNaMeta(
  creds: { phoneNumberId: string; token: string; graphVersion: string },
  envelope: OutboundEnvelope,
  corpo: Record<string, unknown>,
): Promise<{ externalId: string | null }> {

    await envelope.beforeSend?.();
    const url = `https://graph.facebook.com/${creds.graphVersion}/${creds.phoneNumberId}/messages`;
    const pedido = JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: envelope.to,
      ...corpo,
      // Resposta a um balão: o celular da cliente mostra a citação (sem isto a Central citava e o WhatsApp não).
      ...(envelope.replyToExternalId ? { context: { message_id: envelope.replyToExternalId } } : {}),
    });

    for (let tentativa = 0; ; tentativa += 1) {
      let res: Response;
      try {
        res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.token}`,
            "Content-Type": "application/json",
          },
          body: pedido,
          // Sem teto, um pedido que a rede engole fica aberto para sempre e a mensagem nunca sai
          // de `queued` — ninguém fica sabendo que ela não foi.
          signal: AbortSignal.timeout(TETO_DO_ENVIO_MS),
        });
      } catch (err) {
        if (tentativa < ESPERAS_ENTRE_TENTATIVAS_MS.length && falhaAntesDeSair(err)) {
          await esperar(ESPERAS_ENTRE_TENTATIVAS_MS[tentativa]!);
          continue;
        }
        throw err;
      }

      const body = (await res.json().catch(() => ({}))) as {
        messages?: { id?: string }[];
        error?: { code?: number; message?: string; error_data?: { details?: string } };
      };

      if (!res.ok || body.error) {
        if (tentativa < ESPERAS_ENTRE_TENTATIVAS_MS.length && recusaPassageiraDaMeta(body.error?.code)) {
          await esperar(ESPERAS_ENTRE_TENTATIVAS_MS[tentativa]!);
          continue;
        }
        // `details` é o campo que diz QUAL parâmetro divergiu; sem ele o operador lê
        // "Parameter format does not match" e não tem pista nenhuma.
        const detalhe = body.error?.error_data?.details ?? body.error?.message ?? `http_${res.status}`;
        throw new Error(`meta_${body.error?.code ?? res.status}: ${detalhe}`);
      }

      return { externalId: body.messages?.[0]?.id ?? null };
    }
}

/** Teto da subida do arquivo para a Meta; estourou, o envio segue pelo link. */
const TETO_DA_SUBIDA_MS = 20_000;

/**
 * Sobe o arquivo para a Meta (`POST /{phone_number_id}/media`) e devolve o `id` com que ela o envia.
 *
 * Por quê: com `link`, é a Meta que vem buscar o arquivo no nosso storage, e às vezes o pedido dela nem chega —
 * medido 28/11–04/12: 57 envios da agente recusados com `131053 Media upload error`, e o storage não registrou
 * pedido algum para eles (o mesmo arquivo, reenviado minutos depois, foi buscado em ~1 min). Subindo daqui, a
 * Meta não depende de alcançar o nosso domínio.
 *
 * Falhou (download, subida, resposta sem id): `null`, e o envio segue pelo `link` como antes — nunca pior que hoje.
 * shortcut: sobe a cada envio (o mesmo arquivo pode subir várias vezes); guardar o id (vale 30 dias) se o volume pesar.
 */
export async function subirMidiaNaMeta(
  creds: { phoneNumberId: string; token: string; graphVersion: string },
  media: NonNullable<OutboundEnvelope["media"]>,
): Promise<string | null> {
  try {
    const arquivo = await fetch(media.url, { signal: AbortSignal.timeout(TETO_DA_SUBIDA_MS) });
    if (!arquivo.ok) return null;
    const tipo = (media.mime || arquivo.headers.get("content-type") || "application/octet-stream").split(";")[0]!.trim();
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", tipo);
    form.append("file", new Blob([await arquivo.arrayBuffer()], { type: tipo }), media.filename ?? "arquivo");
    const res = await fetch(`https://graph.facebook.com/${creds.graphVersion}/${creds.phoneNumberId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.token}` },
      body: form,
      signal: AbortSignal.timeout(TETO_DA_SUBIDA_MS),
    });
    const corpo = (await res.json().catch(() => ({}))) as { id?: string };
    return res.ok && typeof corpo.id === "string" && corpo.id ? corpo.id : null;
  } catch {
    return null;
  }
}

/** O que a Graph diz do número (`GET /{phone_number_id}?fields=quality_rating,status,health_status`). */
export interface NumeroNaMeta {
  quality_rating?: string;
  status?: string;
  health_status?: {
    can_send_message?: string;
    entities?: Array<{
      entity_type?: string;
      can_send_message?: string;
      errors?: Array<{ error_code?: number; error_description?: string }>;
    }>;
  };
}

const QUALIDADE: Record<string, string> = { RED: "qualidade baixa (vermelha)", YELLOW: "qualidade média (amarela)" };
/** Número fora do ar pela própria Meta. `FLAGGED`/`RESTRICTED` são alerta de qualidade/limite: o número segue respondendo. */
const NUMERO_FORA = new Set(["BANNED", "DELETED", "DISCONNECTED"]);
/**
 * Bloqueios que só barram a conversa INICIADA PELA EMPRESA: responder na janela funciona. Medido em 30/11/2026 no
 * 5617 e no 7336 (141006, forma de pagamento) — marcar esses como fora do ar tiraria do ar números que atendem.
 */
const SO_INICIADA_PELA_EMPRESA = new Set([141006]);
/** Erros de chamada de voz por SIP (138024/138025): não dizem nada sobre mensagem. */
const SO_DE_CHAMADA = new Set([138024, 138025]);

/**
 * A saúde do número pela própria Meta. Responder ao `GET` não basta: medido em 30/11/2026, o 3056 com a conta banida
 * (`status: BANNED`, 141014 "The WABA is banned") seguia respondendo, e a tela dizia "conectado" com o número parado.
 * Fora (BANNED/DELETED/DISCONNECTED) ou bloqueado por motivo que não seja só a conversa iniciada pela empresa é
 * `FAILED`; o resto (pagamento, qualidade amarela/vermelha, limite) segue `WORKING`, com o motivo à vista. Pura.
 */
export function saudeDoNumeroNaMeta(n: NumeroNaMeta): ChannelHealth {
  const bloqueios = (n.health_status?.entities ?? [])
    .filter((e) => e.can_send_message === "BLOCKED")
    .flatMap((e) => e.errors ?? [])
    .filter((e) => !SO_DE_CHAMADA.has(e.error_code ?? 0));
  const graves = bloqueios.filter((e) => !SO_INICIADA_PELA_EMPRESA.has(e.error_code ?? 0));
  const bloqueadoSemMotivo = n.health_status?.can_send_message === "BLOCKED" && bloqueios.length === 0;
  if ((n.status && NUMERO_FORA.has(n.status)) || graves.length > 0 || bloqueadoSemMotivo) {
    const motivo = graves[0]?.error_description ?? (n.status && NUMERO_FORA.has(n.status) ? `número ${n.status}` : "envio bloqueado");
    return { reachable: true, status: "FAILED", detail: `Bloqueado pela Meta: ${motivo}`.slice(0, 200) };
  }
  const avisos = [
    n.quality_rating ? QUALIDADE[n.quality_rating] : undefined,
    bloqueios.length > 0 ? "não inicia conversas (forma de pagamento com erro)" : undefined,
    n.status === "FLAGGED" || n.status === "RESTRICTED" ? `número ${n.status}` : undefined,
  ].filter(Boolean);
  return { reachable: true, status: "WORKING", detail: avisos.length ? `Meta: ${avisos.join(", ")}` : null };
}
