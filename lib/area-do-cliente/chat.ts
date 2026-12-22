/**
 * O CHAT DA ÁREA — a conversa com a empresa dentro da área do cliente, como um aplicativo de conversa.
 *
 * ─── Por quê ─────────────────────────────────────────────────────────────────────────────────────
 * Pedido do dono em 02/11/2026: "ir tirando o poder do zap e fazer os atendimentos por ali". Até aqui a
 * área tinha um "Fale com a gente" que gravava num lugar à parte (`area_mensagens`), que só a equipe
 * respondia, e o histórico do WhatsApp só para ler. Medido: 1 mensagem no "Fale com a gente" desde que ele
 * existe, enquanto 27 pessoas entraram na área numa semana.
 *
 * ─── Como ────────────────────────────────────────────────────────────────────────────────────────
 * A conversa é UMA SÓ. O que a pessoa escreve na área vira mensagem de ENTRADA na mesma conversa do Desk
 * (a do número que a atende), marcada `metadata.origem = 'area'`, e passa pelos mesmos efeitos de qualquer
 * entrada (`aplicarEfeitosPosEntrada`): o agente acorda, lê o histórico inteiro e responde. Para onde a
 * resposta vai é decidido no envio (`canal-da-resposta.ts`): escreveu na área, a resposta fica na área.
 *
 * A área lê `messages` do contato, dos dois lados e de todas as origens: quem conversou pelo WhatsApp vê
 * a mesma conversa ali, e continua de onde parou.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { ORIGEM_DA_ENTRADA_PELA_AREA, aplicarEfeitosPosEntrada } from "@/lib/channels/pos-entrada";
import { marcarConversaComMensagem } from "@/lib/channels/marcar-conversa";
import { LINHA_SEM_BOTAO, ehSaidaDoAtendimento, lerBotoesDeResposta } from "@/lib/channels/botoes-de-resposta";
import type { createAdminClient } from "@/lib/supabase/admin";

import { nomeDoMaterial } from "./dados";
import { MARCA_DO_AVISO, ORIGEM_DA_AREA } from "./marcas";
import { numerosDoAgente, numerosExtrasPorAgente } from "@/lib/ai/agents/numeros-do-agente";

export { MARCA_DO_AVISO, ORIGEM_DA_AREA };
/** O bucket privado das mídias da conversa (o mesmo do canal). */
export const BUCKET_DO_CHAT = "whatsapp-media";
/** Quantas mensagens o chat traz de uma vez. */
export const LIMITE_DO_CHAT = 300;
/** Validade do endereço assinado de uma mídia do chat. */
const VALIDADE_DA_MIDIA_S = 3_600;
/** Teto de um arquivo mandado pela área (áudio gravado ou foto). */
export const TETO_DO_ARQUIVO_BYTES = 16 * 1024 * 1024;

export type TipoNoChat = "texto" | "imagem" | "audio" | "video" | "documento" | "pix";

export interface MensagemDoChat {
  id: string;
  de: "voce" | "empresa";
  tipo: TipoNoChat;
  /** O texto do balão: a mensagem, a legenda, ou (no Pix) a frase antes do código. */
  texto: string;
  /** O código Pix copia e cola, quando a mensagem traz um — ou a chave Pix, quando ela veio sozinha no balão. */
  pix: string | null;
  /** `pix` é a CHAVE (CNPJ, CPF, telefone, e-mail ou aleatória), não o código copia e cola. */
  pixEhChave: boolean;
  /** As respostas de tocar que o WhatsApp mostraria como botões (`metadata.reply_buttons`). */
  botoes: string[] | null;
  /** O endereço assinado da mídia, quando há. */
  midia: string | null;
  /** A transcrição do áudio, quando já existe. */
  transcricao: string | null;
  quando: string;
  /** `lida`: a empresa respondeu depois (das suas) ou você já abriu o chat depois (das dela). */
  status: "enviada" | "entregue" | "lida" | "falhou";
  /** A resposta da empresa foi entregue NO APP (`metadata.entrega = 'area'`, `_handler.ts`), e não pelo canal. */
  noApp: boolean;
  /**
   * A mensagem passou pelo app (ela escreveu aqui, `metadata.origem = 'area'`, ou a resposta ficou aqui,
   * `metadata.entrega = 'area'`). `false` é conversa de antes, pelo canal — é o que acende o recado do topo.
   */
  peloApp: boolean;
}


export { naoLidasNoApp } from "./nao-lidas";

export interface LinhaDaMensagem {
  id: string;
  direction: string;
  type: string;
  body: string | null;
  media_storage_path: string | null;
  media_derived_text: string | null;
  status: string | null;
  read_at: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

/** O código Pix copia e cola dentro de um texto: começa em `000201` e vai até o fim da linha. */
const CODIGO_PIX = /(?:^|\s)(000201\S{20,})/;
/**
 * A chave Pix SOZINHA no balão, como a agente manda depois de "Pra pagar no Pix": CNPJ, CPF, telefone, e-mail ou
 * chave aleatória. No WhatsApp ela segura o dedo e copia; no app vira o cartão com o botão de copiar.
 */
const CHAVE_PIX_SOZINHA =
  /^(?:\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\+?55\s?\(?\d{2}\)?\s?9?\d{4}-?\d{4}|[^\s@]+@[^\s@]+\.[a-z]{2,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const TIPO_NO_CHAT: Record<string, TipoNoChat> = {
  text: "texto",
  image: "imagem",
  audio: "audio",
  video: "video",
  document: "documento",
  sticker: "imagem",
};

/**
 * Regra pura: as linhas de `messages` do contato viram os balões do chat, da mais antiga para a mais nova.
 * Saem o aviso pelo canal (ele existe para trazer a pessoa ATÉ aqui), o que não tem conteúdo nenhum, e
 * linhas de sistema (reação, cartão de contato). `urls` traz o endereço assinado de cada mídia, pela id.
 */
export function mensagensDoChat(linhas: readonly LinhaDaMensagem[], urls: ReadonlyMap<string, string> = new Map()): MensagemDoChat[] {
  const saida: MensagemDoChat[] = [];
  const ordenadas = [...linhas].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  // A última resposta da empresa marca como lidas as mensagens dela que vieram antes.
  const ultimaDaEmpresa = [...ordenadas].reverse().find((l) => l.direction === "outbound")?.created_at ?? null;
  for (const l of ordenadas) {
    if (l.metadata?.[MARCA_DO_AVISO] === true) continue;
    const base = TIPO_NO_CHAT[l.type];
    if (!base) continue;
    // A saída por texto é do WhatsApp sem botão ("responda: parar atendimento"); no app ela não tem efeito.
    const corpo = (l.body ?? "").replace(LINHA_SEM_BOTAO, "").trim();
    const midia = l.media_storage_path ? (urls.get(l.id) ?? null) : null;
    if (base !== "texto" && !midia && corpo === "" && !(l.media_derived_text ?? "").trim()) continue;
    if (base === "texto" && corpo === "") continue;
    const de = l.direction === "inbound" ? "voce" : "empresa";
    const codigo = base === "texto" ? (CODIGO_PIX.exec(corpo)?.[1] ?? null) : null;
    const chave = base === "texto" && !codigo && de === "empresa" && CHAVE_PIX_SOZINHA.test(corpo) ? corpo : null;
    const pix = codigo ?? chave;
    const botoes = de === "empresa" ? lerBotoesDeResposta(l.metadata) : null;
    const status: MensagemDoChat["status"] =
      l.status === "failed"
        ? "falhou"
        : de === "voce"
          ? ultimaDaEmpresa !== null && ultimaDaEmpresa > l.created_at
            ? "lida"
            : "entregue"
          : l.read_at
            ? "lida"
            : l.status === "queued"
              ? "enviada"
              : "entregue";
    saida.push({
      id: l.id,
      de,
      tipo: pix ? "pix" : base,
      // O documento leva o nome do material (a legenda ou o nome legível do arquivo), não só "PDF" (22/12/2026).
      texto: pix ? corpo.replace(pix, "").trim() : base === "documento" ? (nomeDoMaterial({ body: corpo, media_storage_path: l.media_storage_path }) ?? "") : corpo,
      pix,
      pixEhChave: chave !== null,
      // Os de saída ("Parar atendimento") ficam de fora: no app a conversa não se encerra por botão.
      botoes: botoes && botoes.length > 0 && !ehSaidaDoAtendimento(botoes) ? botoes.map((b) => b.title) : null,
      midia,
      transcricao: base === "audio" ? ((l.media_derived_text ?? "").trim() || null) : null,
      quando: l.created_at,
      status,
      noApp: de === "empresa" && l.metadata?.entrega === "area",
      peloApp: de === "empresa" ? l.metadata?.entrega === "area" : l.metadata?.origem === ORIGEM_DA_AREA,
    });
  }
  return saida;
}

/** O chat do contato, com os endereços das mídias assinados. */
export async function lerChat(admin: SupabaseClient, orgId: string, contactId: string): Promise<MensagemDoChat[]> {
  const { data } = await admin
    .from("messages")
    .select("id, direction, type, body, media_storage_path, media_derived_text, status, read_at, metadata, created_at")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .order("created_at", { ascending: false })
    .limit(LIMITE_DO_CHAT);
  const linhas = (data ?? []) as LinhaDaMensagem[];
  const comMidia = linhas.filter((l) => l.media_storage_path && TIPO_NO_CHAT[l.type] && TIPO_NO_CHAT[l.type] !== "texto");
  const urls = new Map<string, string>();
  if (comMidia.length > 0) {
    const { data: assinadas } = await admin.storage
      .from(BUCKET_DO_CHAT)
      .createSignedUrls(comMidia.map((l) => l.media_storage_path as string), VALIDADE_DA_MIDIA_S);
    comMidia.forEach((l, i) => {
      const url = assinadas?.[i]?.signedUrl;
      if (url) urls.set(l.id, url);
    });
  }
  return mensagensDoChat(linhas, urls);
}

/**
 * A pessoa abriu o chat: as mensagens da empresa até agora ficam lidas, e a presença dela na área é
 * renovada — é por ela que o aviso pelo canal sabe se ela está olhando (`canal-da-resposta.ts`).
 */
export async function marcarChatVisto(admin: SupabaseClient, orgId: string, contactId: string, sessaoId: string): Promise<void> {
  const agora = new Date().toISOString();
  await Promise.all([
    admin
      .from("messages")
      .update({ read_at: agora })
      .eq("organization_id", orgId)
      .eq("contact_id", contactId)
      .eq("direction", "outbound")
      .is("read_at", null),
    admin.from("area_sessoes").update({ last_seen_at: agora }).eq("id", sessaoId).eq("organization_id", orgId),
  ]);
}

/**
 * O agente está escrevendo para esta pessoa agora: há um turno dela na fila, vencido ou para os próximos
 * segundos (a janela de agrupamento), ou rodando. É o "digitando…" do chat.
 */
export async function empresaDigitando(admin: SupabaseClient, orgId: string, contactId: string): Promise<boolean> {
  const { data } = await admin
    .from("job_queue")
    .select("id")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .in("kind", ["inbound_turn", "followup_turn"])
    .in("status", ["pending", "running"])
    .lte("run_after", new Date(Date.now() + 2 * 60_000).toISOString())
    .limit(1);
  return (data ?? []).length > 0;
}

/**
 * A conversa do contato que falou por último, num número que ainda está ligado. `null` = o contato nunca
 * conversou: `garantirConversaDaArea` cria a conversa na primeira mensagem dela pela área.
 */
export async function conversaDaArea(
  admin: SupabaseClient,
  orgId: string,
  contactId: string,
): Promise<{ id: string; channelSessionId: string } | null> {
  const { data } = await admin
    .from("conversations")
    .select("id, channel_session_id, last_message_at, channel_sessions:channel_session_id(archived_at)")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("is_group", false)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(10);
  const linhas = (data ?? []) as unknown as Array<{
    id: string;
    channel_session_id: string;
    channel_sessions: { archived_at: string | null } | null;
  }>;
  const viva = linhas.find((c) => !c.channel_sessions?.archived_at) ?? null;
  return viva ? { id: viva.id, channelSessionId: viva.channel_session_id } : null;
}

interface SessaoCandidata {
  id: string;
  status: string | null;
  archived_at: string | null;
}
interface AgenteCandidato {
  id?: string;
  /** Números extras do agente (migration 0962), além do principal da versão. */
  extras?: readonly string[];
  priority: number | null;
  archived_at: string | null;
  version: { channel_session_id: string | null } | Array<{ channel_session_id: string | null }> | null;
}

/**
 * Regra pura: o número que atende quem escreve pela área SEM nunca ter conversado por canal nenhum. É o do
 * agente publicado de maior prioridade (o mesmo critério do despacho: maior `priority` vence), num número
 * não arquivado; o que está ligado (`WORKING`) vem antes. Sem agente publicado, qualquer número ligado — a
 * equipe responde pelo Desk. A pessoa nunca vê o número: a conversa só existe para o Desk e o agente terem
 * onde gravar, e a resposta fica na área (`canal-da-resposta.ts`).
 */
export function sessaoParaAArea(sessoes: readonly SessaoCandidata[], agentes: readonly AgenteCandidato[]): string | null {
  const vivas = sessoes.filter((s) => !s.archived_at);
  if (vivas.length === 0) return null;
  const ligadaPrimeiro = (a: SessaoCandidata, b: SessaoCandidata) => Number(b.status === "WORKING") - Number(a.status === "WORKING");
  const prioridade = new Map<string, number>();
  for (const ag of agentes) {
    const versao = Array.isArray(ag.version) ? (ag.version[0] ?? null) : ag.version;
    if (ag.archived_at) continue;
    const p = ag.priority ?? 0;
    for (const sid of numerosDoAgente(versao?.channel_session_id, ag.extras)) {
      if (!prioridade.has(sid) || p > (prioridade.get(sid) as number)) prioridade.set(sid, p);
    }
  }
  const comAgente = vivas
    .filter((s) => prioridade.has(s.id))
    .sort((a, b) => (prioridade.get(b.id) as number) - (prioridade.get(a.id) as number) || ligadaPrimeiro(a, b));
  if (comAgente[0]) return comAgente[0].id;
  return [...vivas].sort(ligadaPrimeiro)[0]?.id ?? null;
}

/** Lê os números e os agentes da empresa e escolhe onde a conversa da área nasce (`sessaoParaAArea`). */
export async function numeroDaArea(admin: SupabaseClient, orgId: string): Promise<string | null> {
  const [{ data: sessoes }, { data: agentes }] = await Promise.all([
    admin.from("channel_sessions").select("id, status, archived_at").eq("organization_id", orgId).is("archived_at", null),
    admin
      .from("ai_agents")
      .select("id, priority, archived_at, version:ai_agent_versions!ai_agents_published_version_id_fkey(channel_session_id)")
      .eq("organization_id", orgId)
      .is("archived_at", null)
      .not("published_version_id", "is", null),
  ]);
  // Sem os extras a área ainda acha o principal; não vale derrubar a conversa por isso.
  const extras = await numerosExtrasPorAgente(admin, [orgId]).catch(() => new Map<string, string[]>());
  const candidatos = ((agentes ?? []) as unknown as AgenteCandidato[]).map((a) => ({ ...a, extras: a.id ? extras.get(a.id) : undefined }));
  return sessaoParaAArea((sessoes ?? []) as SessaoCandidata[], candidatos);
}

/**
 * A conversa onde a mensagem da área entra — e, se a pessoa nunca conversou por canal nenhum (chegou pelo
 * quiz, pela página de vendas, pelo e-mail), a conversa nasce agora, no número de `numeroDaArea`. O chat da
 * área é aberto: ninguém precisa mandar "oi" no WhatsApp antes. Duas mensagens ao mesmo tempo não criam duas
 * conversas: a única por (contato, número) recusa a segunda, que relê a primeira.
 */
export async function garantirConversaDaArea(
  admin: SupabaseClient,
  orgId: string,
  contactId: string,
): Promise<{ id: string; channelSessionId: string } | null> {
  const existente = await conversaDaArea(admin, orgId, contactId);
  if (existente) return existente;
  const numero = await numeroDaArea(admin, orgId);
  if (!numero) return null;
  const { data, error } = await admin
    .from("conversations")
    .insert({ organization_id: orgId, contact_id: contactId, channel_session_id: numero, status: "open", metadata: { origem: ORIGEM_DA_AREA } })
    .select("id, channel_session_id")
    .single();
  if (!error && data) {
    const c = data as { id: string; channel_session_id: string };
    return { id: c.id, channelSessionId: c.channel_session_id };
  }
  // Corrida (a outra mensagem criou primeiro) ou conversa antiga num número que já existia: relê.
  const { data: ja } = await admin
    .from("conversations")
    .select("id, channel_session_id")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("channel_session_id", numero)
    .eq("is_group", false)
    .maybeSingle();
  const c = ja as { id: string; channel_session_id: string } | null;
  return c ? { id: c.id, channelSessionId: c.channel_session_id } : null;
}

/** Dá para escrever pela área? Há conversa, ou há um número onde ela pode nascer. */
export async function chatDaAreaAberto(admin: SupabaseClient, orgId: string, contactId: string): Promise<boolean> {
  if (await conversaDaArea(admin, orgId, contactId)) return true;
  return (await numeroDaArea(admin, orgId)) !== null;
}

export type ConteudoDaArea =
  | { tipo: "texto"; texto: string }
  | { tipo: "arquivo"; bytes: Uint8Array; mime: string; legenda: string | null };

/** O tipo da mensagem pelo MIME do arquivo que veio da área. `null` = não aceito. */
export function tipoDoArquivo(mime: string): "audio" | "image" | "document" | null {
  const m = mime.toLowerCase().split(";")[0]!.trim();
  // O comprovante que o banco exporta em PDF: o leitor de comprovante já lê PDF (`lib/messaging/media/derive.ts`).
  if (m === "application/pdf") return "document";
  if (m.startsWith("audio/")) return "audio";
  if (m === "image/jpeg" || m === "image/png" || m === "image/webp" || m === "image/heic") return "image";
  return null;
}

/**
 * O tipo REAL do arquivo, pelos primeiros bytes — o MIME que o navegador declara é dado da cliente e pode mentir
 * (um executável chamado `foto.jpg` chega com `image/jpeg`). Só os formatos que a área aceita; `null` = nenhum.
 * Áudio vale pela assinatura e não pelo subtipo declarado: o Safari grava `audio/mp4` e há navegador que diz `webm`.
 */
export function mimePelosBytes(b: Uint8Array): string | null {
  const ascii = (de: number, ate: number) => String.fromCharCode(...b.subarray(de, ate));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "audio/wav";
  if (ascii(4, 8) === "ftyp") return /^(heic|heix|heim|heis|mif1|msf1)/.test(ascii(8, 12)) ? "image/heic" : "audio/mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (ascii(0, 4) === "OggS") return "audio/ogg";
  if (ascii(0, 3) === "ID3" || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return (b[1]! & 0x06) === 0 ? "audio/aac" : "audio/mpeg";
  return null;
}

const EXTENSAO: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/aac": "aac",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "audio/wav": "wav",
  "application/pdf": "pdf",
};

/** A prévia da conversa no Desk para o que chegou pela área. */
export function previaDaArea(c: ConteudoDaArea): string {
  if (c.tipo === "texto") return c.texto.slice(0, 120);
  const t = tipoDoArquivo(c.mime);
  if (t === "audio") return "🎤 Áudio (pela área)";
  return `${t === "document" ? "📄" : "📷"} ${c.legenda ?? (t === "document" ? "PDF" : "Foto")} (pela área)`.slice(0, 120);
}

/**
 * A pessoa escreveu (ou mandou áudio/foto) pela área: grava como ENTRADA na conversa dela e aplica os
 * efeitos de toda entrada, na mesma ordem dos canais. Mídia sobe para o bucket da conversa e pede a
 * derivação (transcrição/descrição), que o dreno espera antes de acordar o agente.
 */
export async function receberDaArea(
  admin: ReturnType<typeof createAdminClient>,
  args: { orgId: string; contactId: string; nome: string | null; conteudo: ConteudoDaArea },
): Promise<{ ok: true; mensagem: MensagemDoChat } | { ok: false; motivo: "sem_conversa" | "arquivo_recusado" | "falhou" }> {
  const conversa = await garantirConversaDaArea(admin as unknown as SupabaseClient, args.orgId, args.contactId);
  if (!conversa) return { ok: false, motivo: "sem_conversa" };
  const agora = new Date().toISOString();
  const id = crypto.randomUUID();

  let tipo: "text" | "audio" | "image" | "document" = "text";
  let corpo: string | null = null;
  let caminho: string | null = null;
  let mime: string | null = null;
  let tamanho: number | null = null;
  if (args.conteudo.tipo === "texto") {
    corpo = args.conteudo.texto;
  } else {
    const t = tipoDoArquivo(args.conteudo.mime);
    const real = mimePelosBytes(args.conteudo.bytes);
    if (!t || !real || tipoDoArquivo(real) !== t || args.conteudo.bytes.byteLength > TETO_DO_ARQUIVO_BYTES) {
      return { ok: false, motivo: "arquivo_recusado" };
    }
    tipo = t;
    // Grava com o tipo dos bytes: é ele que o bucket serve e que a transcrição/visão recebe.
    mime = real;
    tamanho = args.conteudo.bytes.byteLength;
    corpo = args.conteudo.legenda;
    // O caminho é o da conversa: é o que o envio e a área conferem (`isMediaPathOwnedBy`).
    caminho = `${args.orgId}/${conversa.id}/area-${id}.${EXTENSAO[mime] ?? "bin"}`;
    const { error } = await admin.storage.from(BUCKET_DO_CHAT).upload(caminho, args.conteudo.bytes, { contentType: mime, upsert: false });
    if (error) return { ok: false, motivo: "falhou" };
  }

  const { data, error } = await admin
    .from("messages")
    .insert({
      id,
      organization_id: args.orgId,
      conversation_id: conversa.id,
      channel_session_id: conversa.channelSessionId,
      contact_id: args.contactId,
      type: tipo,
      direction: "inbound",
      status: "delivered",
      body: corpo,
      media_storage_path: caminho,
      media_mime: mime,
      media_size_bytes: tamanho,
      sent_at: agora,
      delivered_at: agora,
      metadata: { origem: ORIGEM_DA_AREA },
    })
    .select("id, direction, type, body, media_storage_path, media_derived_text, status, read_at, metadata, created_at")
    .single();
  if (error || !data) return { ok: false, motivo: "falhou" };

  if (caminho) {
    const { error: erroDoPedido } = await admin.rpc("emit_event" as never, {
      p_event_type: "media.derive_requested",
      p_entity_kind: "message",
      p_entity_id: id,
      p_payload: { message_id: id },
      p_metadata: { source: "area" },
      p_organization_id: args.orgId,
    } as never);
    if (erroDoPedido) console.error("[area.chat] pedido de transcrição falhou", erroDoPedido.message);
  }

  await marcarConversaComMensagem(admin as unknown as SupabaseClient, {
    organizationId: args.orgId,
    conversationId: conversa.id,
    direction: "inbound",
    preview: previaDaArea(args.conteudo),
    at: agora,
    canal: "area",
  });
  await aplicarEfeitosPosEntrada(admin, {
    organizationId: args.orgId,
    contactId: args.contactId,
    conversationId: conversa.id,
    messageId: id,
    channelSessionId: conversa.channelSessionId,
    texto: corpo,
    nomeDoContato: args.nome,
    origem: ORIGEM_DA_ENTRADA_PELA_AREA,
  });

  let midia: string | null = null;
  if (caminho) {
    const { data: assinada } = await admin.storage.from(BUCKET_DO_CHAT).createSignedUrl(caminho, VALIDADE_DA_MIDIA_S);
    midia = assinada?.signedUrl ?? null;
  }
  const linha = data as LinhaDaMensagem;
  const [mensagem] = mensagensDoChat([linha], midia ? new Map([[linha.id, midia]]) : new Map());
  return mensagem ? { ok: true, mensagem } : { ok: false, motivo: "falhou" };
}
