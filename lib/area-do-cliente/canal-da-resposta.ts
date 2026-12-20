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
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { capabilitiesOf } from "@/lib/channels/capabilities";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import type { ChannelProvider } from "@/lib/channels/types";

import { lerConfigDaArea } from "./config";
import { MARCA_DA_ENTREGA_DO_TRABALHO, MARCA_DO_AVISO, ORIGEM_DA_AREA } from "./marcas";
import { avisoDaRespostaNoApp } from "./avisos";
import { avisarOContato } from "./avisos-servidor";
import { registrarEvento } from "./eventos";
import { gerarToken, hashDoToken } from "./token";
import { VALIDADE_DO_CONVITE_DIAS, caminhoPublicoDaArea, origemDaArea } from "./vocabulario";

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

/** Lê a última entrada da conversa e decide. Na dúvida (erro de leitura), sai pelo canal — como sempre foi. */
export async function respostaVaiParaAArea(
  db: SupabaseClient,
  args: { organizationId: string; conversationId: string; contactId?: string; metadata?: Record<string, unknown> | null },
): Promise<boolean> {
  if (args.metadata?.[MARCA_DO_AVISO] === true || args.metadata?.entrega === "canal") return false;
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
  },
  agora: Date,
): boolean {
  const t = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
  const visto = t(s.vistoEm);
  if (visto !== null && agora.getTime() - visto < AUSENTE_DEPOIS_DE_MS) return false;
  const avisado = t(s.avisadoEm);
  // Já avisou e ela não voltou à área desde então: um aviso basta.
  if (avisado !== null && (visto === null || avisado > visto)) return false;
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
      admin.from("organizations").select("slug, settings").eq("id", args.organizationId).maybeSingle(),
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
      admin.from("contacts").select("name, display_name").eq("id", args.contactId).eq("organization_id", args.organizationId).maybeSingle(),
    ]);
    const settings = (org as { settings?: unknown } | null)?.settings;
    const config = lerConfigDaArea(settings);
    const slug = (org as { slug?: string } | null)?.slug;
    if (!slug || !config.ativo) return null;
    const linhas = (entradas ?? []) as Array<{ created_at: string; metadata: Record<string, unknown> | null }>;
    const vistoEm = ((sessoes ?? [])[0] as { last_seen_at?: string } | undefined)?.last_seen_at ?? null;
    if (vistoEm && Date.now() - new Date(vistoEm).getTime() < AUSENTE_DEPOIS_DE_MS) return null;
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
    const sai = deveAvisar(
      {
        vistoEm,
        avisadoEm: ((avisos ?? [])[0] as { created_at?: string } | undefined)?.created_at ?? null,
        ultimaEntradaEm: linhas[0]?.created_at ?? null,
        ultimaEntradaPeloCanalEm: linhas.find((l) => l.metadata?.origem !== ORIGEM_DA_AREA)?.created_at ?? null,
        canalExigeJanela: capabilitiesOf(args.provider as ChannelProvider).requiresTemplates,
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
    return args.entregaDoTrabalho
      ? textoDoAvisoDaEntrega(nome, config.titulo ?? null, link)
      : textoDoAviso(nome, config.guia?.nome ?? null, link);
  } catch {
    return null;
  }
}
