/**
 * OS AVISOS DA ÁREA no servidor: guardar e apagar a inscrição de um aparelho, e a rodada do aviso diário
 * (chamada pelo cron `area-avisos`, de hora em hora).
 *
 * Desde 22/12/2026 o aviso do dia sai na HORA DELA (`horaDela`: quando ela mais abre a área), não mais numa hora
 * só para todo mundo; nunca no silêncio da noite (22h–8h); e não sai para quem já veio hoje. A resposta da guia que
 * chegou durante a noite e ela não leu é avisada na primeira rodada depois das 8h, e conta como o aviso do dia.
 *
 * Mesmas chaves VAPID e mesma biblioteca do aviso da equipe (`lib/notifications/web_push.ts`); a tabela é
 * outra (`area_avisos`), porque quem recebe é o cliente da empresa, não quem trabalha nela.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";

import { partesNoFuso } from "@/lib/agenda/fuso";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { vapidPronto, vapidPublica, vapidSubject } from "@/lib/notifications/vapid";

import { DIAS_DA_HORA_DELA, avisoDaRespostaNoApp, avisoDoDia, configDosAvisos, deveAvisarAgora, emSilencio, horaDelaPelasVisitas } from "./avisos";
import { lerConfigDaArea } from "./config";
import { MARCA_DA_ENTREGA_DO_TRABALHO } from "./marcas";

const FUSO_PADRAO = "America/Sao_Paulo";
const TETO_POR_ORGANIZACAO = 5000;
const DIA_MS = 86_400_000;
/** Contatos por consulta `in (…)`: o endereço da consulta ao PostgREST não estoura. */
const LOTE_DE_CONTATOS = 100;

const diaDe = (instante: Date, fuso: string): string => {
  const p = partesNoFuso(instante, fuso);
  return `${p.ano}-${String(p.mes).padStart(2, "0")}-${String(p.dia).padStart(2, "0")}`;
};

/** Este contato tem o aviso ligado em algum aparelho? Erro de leitura = não (segue o caminho de sempre). */
export async function temAvisoNoCelular(admin: SupabaseClient, organizationId: string, contactId: string): Promise<boolean> {
  if (!vapidPronto()) return false;
  const { data, error } = await admin.from("area_avisos").select("id").eq("organization_id", organizationId).eq("contact_id", contactId).limit(1);
  return !error && (data ?? []).length > 0;
}

/** As visitas dos últimos `DIAS_DA_HORA_DELA` dias, por contato; `null` se a leitura falhou. */
async function visitasPorContato(admin: SupabaseClient, orgId: string, contatos: string[], agora: Date): Promise<Map<string, string[]> | null> {
  const desde = new Date(agora.getTime() - DIAS_DA_HORA_DELA * DIA_MS).toISOString();
  const porContato = new Map<string, string[]>();
  for (let i = 0; i < contatos.length; i += LOTE_DE_CONTATOS) {
    const { data, error } = await admin
      .from("area_eventos")
      .select("contact_id, created_at")
      .eq("organization_id", orgId)
      .eq("tipo", "visitou")
      .gte("created_at", desde)
      .in("contact_id", contatos.slice(i, i + LOTE_DE_CONTATOS))
      .limit(50_000);
    if (error) return null;
    for (const e of (data ?? []) as Array<{ contact_id: string; created_at: string }>) {
      porContato.set(e.contact_id, [...(porContato.get(e.contact_id) ?? []), e.created_at]);
    }
  }
  return porContato;
}

/**
 * As respostas da noite que ela ainda não leu: guardadas no app durante o último silêncio (22h–8h), quando o aviso
 * esperou. Por contato, se alguma delas é a entrega do trabalho. Nas últimas 24 h, a hora do silêncio é a da noite que
 * acabou de passar (a rodada nunca corre dentro dele). `null` se a leitura falhou.
 */
async function respostasDaNoite(admin: SupabaseClient, orgId: string, contatos: string[], agora: Date, fuso: string): Promise<Map<string, boolean> | null> {
  const desde = new Date(agora.getTime() - DIA_MS).toISOString();
  const porContato = new Map<string, boolean>();
  for (let i = 0; i < contatos.length; i += LOTE_DE_CONTATOS) {
    const { data, error } = await admin
      .from("messages")
      .select("contact_id, created_at, metadata")
      .eq("organization_id", orgId)
      .eq("direction", "outbound")
      .eq("metadata->>entrega", "area")
      .is("read_at", null)
      .gte("created_at", desde)
      .in("contact_id", contatos.slice(i, i + LOTE_DE_CONTATOS))
      .limit(5000);
    if (error) return null;
    for (const m of (data ?? []) as Array<{ contact_id: string; created_at: string; metadata: Record<string, unknown> | null }>) {
      if (!emSilencio(partesNoFuso(new Date(m.created_at), fuso).hora)) continue;
      porContato.set(m.contact_id, porContato.get(m.contact_id) === true || m.metadata?.[MARCA_DA_ENTREGA_DO_TRABALHO] === true);
    }
  }
  return porContato;
}

export interface InscricaoDoAparelho {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function guardarInscricao(admin: SupabaseClient, orgId: string, contactId: string, i: InscricaoDoAparelho): Promise<void> {
  const { error } = await admin.from("area_avisos").upsert(
    { organization_id: orgId, contact_id: contactId, endpoint: i.endpoint, p256dh: i.keys.p256dh, auth: i.keys.auth },
    { onConflict: "organization_id,endpoint" },
  );
  if (error) throw new Error(error.message);
}

export async function apagarInscricao(admin: SupabaseClient, orgId: string, contactId: string, endpoint: string): Promise<void> {
  const { error } = await admin
    .from("area_avisos")
    .delete()
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("endpoint", endpoint);
  if (error) throw new Error(error.message);
}

export interface RodadaDosAvisos {
  organizacoes: number;
  enviados: number;
  removidos: number;
  falhas: number;
}

type Envio = (inscricao: { endpoint: string; keys: { p256dh: string; auth: string } }, corpo: string) => Promise<unknown>;

/** O envio pelo web-push com as chaves VAPID da instalação, ou `null` quando elas não estão configuradas. */
async function envioPadrao(): Promise<Envio | null> {
  if (!vapidPronto()) return null;
  webpush.setVapidDetails(await vapidSubject(), vapidPublica()!, env.VAPID_PRIVATE_KEY.trim());
  return (inscricao, corpo) => webpush.sendNotification(inscricao, corpo, { TTL: 6 * 3600 });
}

/**
 * Manda um aviso a TODOS os aparelhos deste contato. Devolve quantos receberam (0 = ninguém: quem chama cai no
 * caminho de sempre). Aparelho que cancelou (404/410) sai da tabela. Nunca lança.
 */
export async function avisarOContato(
  admin: SupabaseClient,
  args: { organizationId: string; contactId: string; corpo: string },
  enviar?: Envio,
): Promise<number> {
  try {
    if (!vapidPronto()) return 0;
    const mandar = enviar ?? (await envioPadrao());
    if (!mandar) return 0;
    const { data } = await admin
      .from("area_avisos")
      .select("id, endpoint, p256dh, auth")
      .eq("organization_id", args.organizationId)
      .eq("contact_id", args.contactId)
      .limit(10);
    let entregues = 0;
    for (const a of (data ?? []) as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>) {
      try {
        await mandar({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, args.corpo);
        entregues += 1;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await admin.from("area_avisos").delete().eq("id", a.id).eq("organization_id", args.organizationId);
        else logger.warn("[area.avisos] aviso ao contato falhou", { organization_id: args.organizationId, status: status ?? 0 });
      }
    }
    return entregues;
  } catch {
    return 0;
  }
}

/**
 * A rodada, de hora em hora: para cada empresa com avisos ligados, fora do silêncio da noite, um aviso por aparelho que
 * ainda não recebeu hoje — a resposta da noite que ela não leu, ou o aviso do dia se agora é a hora dela e ela ainda
 * não veio hoje.
 */
export async function enviarAvisosDoDia(admin: SupabaseClient, agora: Date, enviar?: Envio): Promise<RodadaDosAvisos> {
  const r: RodadaDosAvisos = { organizacoes: 0, enviados: 0, removidos: 0, falhas: 0 };
  if (!vapidPronto()) return r;
  const mandar = enviar ?? (await envioPadrao());
  if (!mandar) return r;

  const { data: orgs, error } = await admin
    .from("organizations")
    .select("id, slug, display_name, timezone, settings")
    .filter("settings->area->avisos->>ativo", "eq", "true")
    .is("suspended_at", null);
  if (error) throw new Error(error.message);

  for (const org of (orgs ?? []) as Array<{ id: string; slug: string; display_name: string | null; timezone: string | null; settings: unknown }>) {
    const area = lerConfigDaArea(org.settings);
    const cfg = configDosAvisos(area.avisos);
    if (!area.ativo || !cfg.ativo) continue;
    const fuso = org.timezone ?? FUSO_PADRAO;
    let parede: ReturnType<typeof partesNoFuso>;
    try {
      parede = partesNoFuso(agora, fuso);
    } catch {
      continue; // fuso inválido numa empresa não derruba a rodada das outras
    }
    if (emSilencio(parede.hora)) continue;
    const hoje = diaDe(agora, fuso);
    r.organizacoes += 1;

    const { data: aparelhos } = await admin
      .from("area_avisos")
      .select("id, contact_id, endpoint, p256dh, auth, ultimo_aviso_dia")
      .eq("organization_id", org.id)
      .limit(TETO_POR_ORGANIZACAO);
    const pendentes = ((aparelhos ?? []) as Array<{ id: string; contact_id: string; endpoint: string; p256dh: string; auth: string; ultimo_aviso_dia: string | null }>).filter(
      (a) => a.ultimo_aviso_dia !== hoje,
    );
    if (pendentes.length === 0) continue;
    const contatos = [...new Set(pendentes.map((a) => a.contact_id))];
    const [visitas, daNoite] = await Promise.all([visitasPorContato(admin, org.id, contatos, agora), respostasDaNoite(admin, org.id, contatos, agora, fuso)]);
    if (!visitas || !daNoite) {
      // Sem saber a hora dela nem o que chegou de noite, ninguém recebe nada errado: tenta de novo na próxima rodada.
      r.falhas += 1;
      logger.warn("[area.avisos] leitura da rodada falhou", { organization_id: org.id });
      continue;
    }
    const titulo = area.titulo || org.display_name || "";
    const icon = `/c/${org.slug}/icone`;
    const horaLocal = (iso: string) => partesNoFuso(new Date(iso), fuso).hora;
    // Por contato: a hora em que o aviso dele sai e o corpo — `null` = nada para ele nesta rodada.
    const doContato = new Map<string, { hora: number; corpo: string } | null>();
    for (const contato of contatos) {
      const entrega = daNoite.get(contato);
      if (entrega !== undefined) {
        const resposta = avisoDaRespostaNoApp({ titulo, slug: org.slug, quem: area.guia?.nome ?? null, entregaDoTrabalho: entrega });
        doContato.set(contato, { hora: parede.hora, corpo: JSON.stringify({ ...resposta, icon }) });
        continue;
      }
      const dela = visitas.get(contato) ?? [];
      const ultima = dela.reduce<string | null>((a, b) => (a === null || b > a ? b : a), null);
      if (ultima && diaDe(new Date(ultima), fuso) === hoje) {
        doContato.set(contato, null); // ela já veio hoje: o aviso não tem o que trazer
        continue;
      }
      const diasSemVir = ultima ? Math.floor((agora.getTime() - new Date(ultima).getTime()) / DIA_MS) : Number.POSITIVE_INFINITY;
      const aviso = avisoDoDia({ titulo, slug: org.slug, temCartaDoDia: Boolean(area.carta_do_dia), diasSemVir });
      doContato.set(contato, { hora: horaDelaPelasVisitas(dela, horaLocal, cfg.hora, agora), corpo: JSON.stringify({ ...aviso, icon }) });
    }

    for (const a of pendentes) {
      const deste = doContato.get(a.contact_id);
      if (!deste || !deveAvisarAgora({ horaLocal: parede.hora, horaDoAviso: deste.hora, hojeLocal: hoje, ultimoAvisoDia: a.ultimo_aviso_dia })) continue;
      // Marca ANTES de mandar: rodada repetida na mesma hora não manda duas vezes.
      const { data: marcado } = await admin
        .from("area_avisos")
        .update({ ultimo_aviso_dia: hoje })
        .eq("id", a.id)
        .or(`ultimo_aviso_dia.is.null,ultimo_aviso_dia.neq.${hoje}`)
        .select("id");
      if (!marcado || marcado.length === 0) continue;
      try {
        await mandar({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, deste.corpo);
        r.enviados += 1;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // O aparelho cancelou a inscrição (ou desinstalou): não há a quem avisar.
          await admin.from("area_avisos").delete().eq("id", a.id);
          r.removidos += 1;
        } else {
          r.falhas += 1;
          logger.warn("[area.avisos] envio falhou", { organization_id: org.id, status: status ?? 0 });
        }
      }
    }
  }
  return r;
}
