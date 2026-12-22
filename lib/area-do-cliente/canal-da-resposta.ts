/**
 * PARA ONDE VAI A RESPOSTA — e o aviso pelo canal quando ela vai para a área.
 *
 * ─── A regra ─────────────────────────────────────────────────────────────────────────────────────
 * A resposta vai para onde a pessoa falou por último. A última mensagem dela veio da área
 * (`metadata.origem = 'area'`, ver `chat.ts`)? A resposta fica na área — do agente, da régua de silêncio,
 * do retorno agendado ou de alguém da equipe pelo Desk. Veio do WhatsApp? Sai pelo WhatsApp, como sempre.
 * Assim a conversa muda de lugar quando ELA muda, sem ninguém escolher.
 *
 * ─── O aviso ─────────────────────────────────────────────────────────────────────────────────────
 * Resposta na área que a pessoa não está olhando não é resposta. Quando ela não abre a área há mais de
 * `AUSENTE_DEPOIS_DE_MS`, sai pelo canal UMA mensagem curta com o link pessoal ("te respondi na sua área"),
 * e só uma até ela voltar à área. O aviso só sai para quem escreveu PELO CANAL nas últimas 24 horas: o
 * chat da área é aberto (não depende do WhatsApp) e quem só conversa por ali não recebe nada fora dela.
 *
 * ─── A entrega do trabalho (14/12/2026) ─────────────────────────────────────────────────────────
 * Pedido do dono: depois do pagamento, o trabalho chega pelo app. Mensagem de fluxo de entrega
 * (`MARCA_DA_ENTREGA_DO_TRABALHO`) vai para a área quando a pessoa JÁ USA o app — abriu nos últimos
 * `DIAS_DE_USO_DO_APP` dias —, e o aviso pelo canal diz que chegou a próxima etapa. Quem nunca abriu o app
 * recebe pelo canal, como sempre: ninguém fica sem o trabalho que pagou por causa de um app que não conhece.
 *
 * ─── O WhatsApp que cobra (22/12/2026) ──────────────────────────────────────────────────────────
 * Pedido do dono: a mensagem que o canal cobra não sai mais; quem está nessa situação é chamado para o chat
 * do app ("esse número vai sair do ar em breve"). Medido em 7 dias: 1.903 mensagens pagas para 57 contatos
 * (33 por pessoa), contra ~90 mil gratuitas da janela do anúncio. Com `so_app_quando_cobrado` ligado, a
 * conversa cujo último envio o provedor carimbou como cobrado tem a resposta guardada no app — o turno roda
 * inteiro (comprovante, pagamento, etiquetas) e nada do que a agente disse se perde — e pelo canal sai só o
 * aviso, repetido a cada `HORAS_ENTRE_AVISOS_DE_SAIDA` enquanto ela seguir escrevendo por lá sem abrir o app.
 * shortcut: a previsão é a marca do envio ANTERIOR — a primeira mensagem paga depois que a janela grátis
 * fecha ainda sai (uma por contato), e quem volta por um anúncio novo segue indo para o app mesmo com a
 * janela grátis aberta. Trocar por uma conta da janela do anúncio se a perda de uma mensagem pesar.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { partesNoFuso } from "@/lib/agenda/fuso";
import { cobradoPorMensagem } from "@/lib/agent-engine/agent/economia-de-mensagem-cobrada";
import { capabilitiesOf } from "@/lib/channels/capabilities";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import type { ChannelProvider } from "@/lib/channels/types";

import { lerConfigDaArea } from "./config";
import { MARCA_DA_ENTREGA_DO_TRABALHO, MARCA_DO_AVISO, ORIGEM_DA_AREA } from "./marcas";
import { avisoDaRespostaNoApp, emSilencio } from "./avisos";
import { avisarOContato, temAvisoNoCelular } from "./avisos-servidor";
import { registrarEvento } from "./eventos";
import { gerarToken, hashDoToken } from "./token";
import { VALIDADE_DO_CONVITE_DIAS, caminhoPublicoDaArea, origemDaArea } from "./vocabulario";

/** A hora agora no relógio da empresa; fuso inválido = meio-dia (fora do silêncio: nada muda para ela). */
function horaDaEmpresa(fuso: string | null | undefined): number {
  try {
    return partesNoFuso(new Date(), fuso || "America/Sao_Paulo").hora;
  } catch {
    return 12;
  }
}

/** Quem segue escrevendo pelo canal cobrado sem abrir o app recebe o aviso de novo depois disto: um por dia, não um por resposta. */
export const HORAS_ENTRE_AVISOS_DE_SAIDA = 20;

/** O canal cobra cada mensagem desta conversa? A última marca do provedor NESTA conversa (a cobrança é por número). */
export async function conversaCobrada(db: SupabaseClient, organizationId: string, conversationId: string): Promise<boolean> {
  const { data, error } = await db
    .from("messages")
    .select("billing_type")
    .eq("organization_id", organizationId)
    .eq("conversation_id", conversationId)
    .eq("direction", "outbound")
    .not("billing_type", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return false;
  return cobradoPorMensagem(((data ?? [])[0] as { billing_type?: string | null } | undefined)?.billing_type ?? null);
}

/**
 * A resposta desta conversa vai para o app porque o canal a cobraria? Só com `so_app_quando_cobrado` ligado e
 * com o que o aviso precisa para sair (área ligada, endereço público): sem aviso, a resposta guardada no app
 * seria silêncio para ela — aí segue pelo canal, paga. Nunca lança.
 */
async function vaiProAppPorSerCobrada(db: SupabaseClient, organizationId: string, conversationId: string): Promise<boolean> {
  try {
    if (!/^https:\/\//.test((process.env.NEXT_PUBLIC_APP_URL ?? "").trim())) return false;
    const { data: org } = await db.from("organizations").select("slug, settings").eq("id", organizationId).maybeSingle();
    const config = lerConfigDaArea((org as { settings?: unknown } | null)?.settings);
    if (!(org as { slug?: string } | null)?.slug || !config.ativo || !config.so_app_quando_cobrado) return false;
    return await conversaCobrada(db, organizationId, conversationId);
  } catch {
    return false;
  }
}

/** Sem abrir a área há mais que isto, ela não está olhando: a resposta ganha o aviso pelo canal. */
export const AUSENTE_DEPOIS_DE_MS = 2 * 60_000;
const DIA_MS = 24 * 3_600_000;
/** Abriu o app nestes dias: a entrega do trabalho vai para o app. */
export const DIAS_DE_USO_DO_APP = 30;

/** A pessoa usa o app? `vistoEm` = a última vez que abriu a área. Puro. */
export function usaOApp(vistoEm: string | null, agora: Date): boolean {
  if (!vistoEm) return false;
  const t = new Date(vistoEm).getTime();
  return Number.isFinite(t) && agora.getTime() - t <= DIAS_DE_USO_DO_APP * DIA_MS;
}

/** A resposta desta conversa fica na área? Puro: recebe a última entrada e os metadados do envio. */
export function vaiParaAArea(
  ultimaEntrada: { metadata: Record<string, unknown> | null } | null,
  metadataDoEnvio: Record<string, unknown> | null | undefined,
): boolean {
  if (metadataDoEnvio?.[MARCA_DO_AVISO] === true) return false;
  if (metadataDoEnvio?.entrega === "canal") return false;
  return ultimaEntrada?.metadata?.origem === ORIGEM_DA_AREA;
}

/**
 * O contato não tem por onde receber pelo canal: sem telefone e sem identidade de WhatsApp. É quem nasceu no app —
 * pelo anúncio que abre a conversa direto no chat (0999), pelo quiz ou pelo Google — e nunca escreveu por número
 * nenhum. Para ele tudo fica no app: o envio pelo canal só falharia. Puro.
 */
export function semCanalProprio(c: { phone_number?: string | null; wa_identity?: string | null; wa_lid?: string | null } | null): boolean {
  if (!c) return false;
  return ![c.phone_number, c.wa_identity, c.wa_lid].some((v) => typeof v === "string" && v.trim() !== "");
}

async function contatoSemCanal(db: SupabaseClient, organizationId: string, contactId: string): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("contacts")
      .select("phone_number, wa_identity, wa_lid")
      .eq("organization_id", organizationId)
      .eq("id", contactId)
      .maybeSingle();
    if (error) return false;
    return semCanalProprio(data as { phone_number: string | null; wa_identity: string | null; wa_lid: string | null } | null);
  } catch {
    return false;
  }
}

/** Lê a última entrada da conversa e decide. Na dúvida (erro de leitura), sai pelo canal — como sempre foi. */
export async function respostaVaiParaAArea(
  db: SupabaseClient,
  args: { organizationId: string; conversationId: string; contactId?: string; metadata?: Record<string, unknown> | null },
): Promise<boolean> {
  // Quem só existe no app recebe no app, até o que pediu o canal: pelo canal não há para onde mandar.
  if (args.contactId && (await contatoSemCanal(db, args.organizationId, args.contactId))) return true;
  if (args.metadata?.[MARCA_DO_AVISO] === true || args.metadata?.entrega === "canal") return false;
  if (await vaiProAppPorSerCobrada(db, args.organizationId, args.conversationId)) return true;
  if (args.metadata?.[MARCA_DA_ENTREGA_DO_TRABALHO] === true && args.contactId) {
    try {
      const { data } = await db
        .from("area_sessoes")
        .select("last_seen_at")
        .eq("organization_id", args.organizationId)
        .eq("contact_id", args.contactId)
        .is("revoked_at", null)
        .order("last_seen_at", { ascending: false })
        .limit(1);
      if (usaOApp(((data ?? [])[0] as { last_seen_at?: string | null } | undefined)?.last_seen_at ?? null, new Date())) return true;
    } catch {
      // Sem saber se ela usa o app, a entrega segue a regra de sempre — nunca some.
    }
  }
  try {
    const { data, error } = await db
      .from("messages")
      .select("metadata")
      .eq("organization_id", args.organizationId)
      .eq("conversation_id", args.conversationId)
      .eq("direction", "inbound")
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return false;
    return vaiParaAArea(((data ?? [])[0] as { metadata: Record<string, unknown> | null } | undefined) ?? null, args.metadata);
  } catch {
    // A leitura não pode derrubar o envio: sem saber, sai pelo canal.
    return false;
  }
}

/**
 * O aviso sai agora? Puro. `vistoEm` = a última vez que ela abriu a área; `avisadoEm` = o último aviso
 * nesta conversa; `ultimaEntradaEm` / `ultimaEntradaPeloCanalEm` = as últimas mensagens dela.
 */
export function deveAvisar(
  s: {
    vistoEm: string | null;
    avisadoEm: string | null;
    ultimaEntradaEm: string | null;
    ultimaEntradaPeloCanalEm: string | null;
    canalExigeJanela: boolean;
    /** O canal cobra esta conversa: o aviso volta depois de `HORAS_ENTRE_AVISOS_DE_SAIDA` mesmo sem ela abrir o app. */
    repetirDepoisDeHoras?: number;
  },
  agora: Date,
): boolean {
  const t = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
  const visto = t(s.vistoEm);
  if (visto !== null && agora.getTime() - visto < AUSENTE_DEPOIS_DE_MS) return false;
  const avisado = t(s.avisadoEm);
  // Já avisou e ela não voltou à área desde então: um aviso basta — menos no canal que cobra, em que ela segue
  // escrevendo por lá e o silêncio seria perder o contato: um aviso a cada `repetirDepoisDeHoras`.
  if (avisado !== null && (visto === null || avisado > visto)) {
    if (!s.repetirDepoisDeHoras || agora.getTime() - avisado < s.repetirDepoisDeHoras * 3_600_000) return false;
  }
  // Só avisa pelo canal quem ESCREVEU PELO CANAL nas últimas 24 h, em qualquer canal: quem só conversa pela
  // área (chegou pelo quiz, pela página, pelo e-mail) nunca recebe mensagem no WhatsApp por causa da área.
  // `canalExigeJanela` fica para quem chama; com esta regra, ele não muda mais o desfecho.
  void s.canalExigeJanela;
  const entrada = t(s.ultimaEntradaPeloCanalEm);
  return entrada !== null && agora.getTime() - entrada < DIA_MS;
}

/** O texto do aviso. Curto, sem oferta: só leva a pessoa até a resposta. */
/** O aviso de uma ENTREGA do trabalho que foi para o app. Curto, sem oferta. Puro. */
export function textoDoAvisoDaEntrega(nomeDaPessoa: string | null, nomeDoApp: string | null, link: string): string {
  const nome = nomeDaPessoa?.trim().split(/\s+/)[0];
  const app = nomeDoApp?.trim() ? `no seu app ${nomeDoApp.trim()}` : "no seu app";
  return `${nome ? `${nome}, ` : ""}chegou a próxima etapa do seu trabalho ${app} 🌙 Toca aqui pra abrir: ${link}`;
}

/**
 * O aviso de quem está no canal que cobra (22/12/2026): a resposta está no app e este número vai sair do ar.
 * Na primeira pessoa, na voz da guia. Uma mensagem, sem oferta nem Pix. Puro.
 */
export function textoDoAvisoDeSaida(nomeDaPessoa: string | null, link: string): string {
  const nome = nomeDaPessoa?.trim().split(/\s+/)[0];
  return `${nome ? `${nome}, ` : ""}te respondi no seu app 🌙 Este número vai sair do ar em breve. Pra gente não perder o contato, continua a conversa comigo por lá: ${link}`;
}

export function textoDoAviso(nomeDaPessoa: string | null, nomeDeQuemResponde: string | null, link: string): string {
  const quem = nomeDeQuemResponde?.trim() || "A gente";
  const nome = nomeDaPessoa?.trim().split(/\s+/)[0];
  return `${nome ? `${nome}, ` : ""}${quem} te respondeu na sua área 🌙 Toca aqui pra ver: ${link}`;
}

/**
 * Monta o aviso desta conversa, ou `null` se não é hora. Cria o link pessoal (convite novo, como o da
 * conversa) só quando o aviso vai sair. Nunca lança: aviso que falha não pode derrubar a resposta.
 */
export async function avisoDaResposta(
  admin: SupabaseClient,
  args: {
    organizationId: string;
    conversationId: string;
    contactId: string;
    provider: string;
    origem: string | undefined;
    /** A resposta que foi para a área é uma entrega do trabalho: o aviso diz isso. */
    entregaDoTrabalho?: boolean;
  },
): Promise<string | null> {
  try {
    const origem = (args.origem ?? "").replace(/\/+$/, "");
    if (!/^https:\/\//.test(origem)) return null;
    const [{ data: org }, { data: sessoes }, { data: avisos }, { data: entradas }, { data: contato }] = await Promise.all([
      admin.from("organizations").select("slug, settings, timezone").eq("id", args.organizationId).maybeSingle(),
      admin
        .from("area_sessoes")
        .select("last_seen_at")
        .eq("organization_id", args.organizationId)
        .eq("contact_id", args.contactId)
        .is("revoked_at", null)
        .order("last_seen_at", { ascending: false })
        .limit(1),
      admin
        .from("messages")
        .select("created_at")
        .eq("organization_id", args.organizationId)
        .eq("conversation_id", args.conversationId)
        .eq("direction", "outbound")
        .eq(`metadata->>${MARCA_DO_AVISO}`, "true")
        .order("created_at", { ascending: false })
        .limit(1),
      admin
        .from("messages")
        .select("created_at, metadata")
        .eq("organization_id", args.organizationId)
        .eq("conversation_id", args.conversationId)
        .eq("direction", "inbound")
        .order("created_at", { ascending: false })
        .limit(50),
      admin.from("contacts").select("name, display_name, phone_number, wa_identity, wa_lid").eq("id", args.contactId).eq("organization_id", args.organizationId).maybeSingle(),
    ]);
    const settings = (org as { settings?: unknown } | null)?.settings;
    const config = lerConfigDaArea(settings);
    const slug = (org as { slug?: string } | null)?.slug;
    if (!slug || !config.ativo) return null;
    const linhas = (entradas ?? []) as Array<{ created_at: string; metadata: Record<string, unknown> | null }>;
    const vistoEm = ((sessoes ?? [])[0] as { last_seen_at?: string } | undefined)?.last_seen_at ?? null;
    if (vistoEm && Date.now() - new Date(vistoEm).getTime() < AUSENTE_DEPOIS_DE_MS) return null;
    // O silêncio da noite (22h–8h, 22/12/2026): quem tem o aviso no celular não é acordada por ele, nem recebe o
    // WhatsApp no lugar. A resposta fica no app e o aviso sai na rodada das 8h (`enviarAvisosDoDia`).
    if (emSilencio(horaDaEmpresa((org as { timezone?: string | null } | null)?.timezone)) && (await temAvisoNoCelular(admin, args.organizationId, args.contactId))) {
      return null;
    }
    // Com o aviso do app ligado, a resposta chega como notificação no celular dela e o WhatsApp fica de fora
    // (20/12/2026, atendimento das clientes no app). Sem aparelho inscrito, segue o aviso pelo canal de sempre.
    const pelaNotificacao = await avisarOContato(admin, {
      organizationId: args.organizationId,
      contactId: args.contactId,
      corpo: JSON.stringify({
        ...avisoDaRespostaNoApp({ titulo: config.titulo || "", slug, quem: config.guia?.nome ?? null, entregaDoTrabalho: args.entregaDoTrabalho }),
        icon: `/c/${slug}/icone`,
      }),
    });
    if (pelaNotificacao > 0) return null;
    // Sem telefone o aviso pelo canal não tem para onde ir: a notificação acima é o único caminho até ela.
    if (semCanalProprio(contato as { phone_number: string | null; wa_identity: string | null; wa_lid: string | null } | null)) return null;
    const cobrada = config.so_app_quando_cobrado === true && (await conversaCobrada(admin, args.organizationId, args.conversationId));
    const sai = deveAvisar(
      {
        vistoEm,
        avisadoEm: ((avisos ?? [])[0] as { created_at?: string } | undefined)?.created_at ?? null,
        ultimaEntradaEm: linhas[0]?.created_at ?? null,
        ultimaEntradaPeloCanalEm: linhas.find((l) => l.metadata?.origem !== ORIGEM_DA_AREA)?.created_at ?? null,
        canalExigeJanela: capabilitiesOf(args.provider as ChannelProvider).requiresTemplates,
        repetirDepoisDeHoras: cobrada ? HORAS_ENTRE_AVISOS_DE_SAIDA : undefined,
      },
      new Date(),
    );
    if (!sai) return null;

    const token = gerarToken();
    const { error } = await admin.from("area_convites").insert({
      organization_id: args.organizationId,
      contact_id: args.contactId,
      token_hash: hashDoToken(token),
      criado_por: null,
      expires_at: new Date(Date.now() + VALIDADE_DO_CONVITE_DIAS * 86_400_000).toISOString(),
    });
    if (error) return null;
    await registrarEvento(admin, { organizationId: args.organizationId, contactId: args.contactId, tipo: "convite_criado", ref: "aviso" });
    const link = `${origemDaArea(config.dominio, origem)}${caminhoPublicoDaArea(slug, config.apelido)}/entrar/${token}?para=conversa`;
    const nome = nomeDoContato(contato as { name: string | null; display_name: string | null } | null);
    if (args.entregaDoTrabalho) return textoDoAvisoDaEntrega(nome, config.titulo ?? null, link);
    return cobrada ? textoDoAvisoDeSaida(nome, link) : textoDoAviso(nome, config.guia?.nome ?? null, link);
  } catch {
    return null;
  }
}
