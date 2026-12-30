/**
 * A LEITURA DA MÃO no servidor (migration 0951): ler a foto, guardar a leitura, mostrar a parte que cabe e
 * dizer se já está paga. As rotas ficam em `app/api/v1/area/publica/[org]/mao`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { llmEdgeConfigFromEnv } from "@/lib/agent-engine/edge/llm/credentials";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { idiomaDaAreaOuPortugues } from "@/lib/i18n/area-servidor";

import { diaNoFuso } from "./dados";
import { NAO_ENCONTRADA } from "./http";
import { registrarEvento } from "./eventos";
import { LINHAS_DA_MAO, leituraNaTela, type LeituraDaMao, type LeituraDaOutraMao, type LinhaDaMao } from "./mao";
import { lerMao, lerOutraMao, responderPerguntaDaMao } from "./mao-ia";
import { semanaDaMeditacao } from "./meditacao";
import { PAGAMENTO_DO_PLANO, temPlanoSemanal } from "./plano-semanal";

export interface MaoNaTela {
  id: string;
  quando: string;
  paga: boolean;
  linhas: Array<{ linha: LinhaDaMao; visto: string; leitura: string | null }>;
  sintese: string | null;
  passo: string | null;
  /** Adicional "As duas mãos" (1004): `null` = não comprado; `outra: null` = comprado, falta a foto. */
  duasMaos: { outra: LeituraDaOutraMao | null } | null;
  /** Adicional "Uma pergunta" (1004): `null` = não comprado; `pergunta: null` = comprado, falta perguntar. */
  pergunta: { pergunta: string | null; resposta: string | null } | null;
}

const COLUNAS = "id, leitura, pago_at, created_at, duas_maos_pago_at, outra_mao, pergunta_pago_at, pergunta, resposta";

type Linha = {
  id: string;
  leitura: unknown;
  pago_at: string | null;
  created_at: string;
  duas_maos_pago_at: string | null;
  outra_mao: unknown;
  pergunta_pago_at: string | null;
  pergunta: string | null;
  resposta: string | null;
};

function outraGravada(v: unknown): LeituraDaOutraMao | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<LeituraDaOutraMao>;
  return typeof o.visto === "string" && typeof o.leitura === "string" ? { visto: o.visto, leitura: o.leitura } : null;
}

/** A leitura gravada, conferida (um jsonb que não tem as cinco linhas não vai à tela). */
export function lerGravada(v: unknown): LeituraDaMao | null {
  if (!v || typeof v !== "object") return null;
  const l = v as Partial<LeituraDaMao>;
  if (!Array.isArray(l.linhas) || typeof l.sintese !== "string" || typeof l.passo !== "string") return null;
  const linhas = LINHAS_DA_MAO.map((id) => l.linhas!.find((x) => x?.linha === id)).filter((x) => x !== undefined);
  if (linhas.length !== LINHAS_DA_MAO.length) return null;
  return { linhas, sintese: l.sintese, passo: l.passo };
}

function naTela(l: Linha): MaoNaTela | null {
  const leitura = lerGravada(l.leitura);
  if (!leitura) return null;
  const paga = l.pago_at !== null;
  return {
    id: l.id,
    quando: l.created_at,
    paga,
    ...leituraNaTela(leitura, paga),
    // Só o que foi pago vai à tela: sem leitura inteira, nenhum adicional aparece.
    duasMaos: paga && l.duas_maos_pago_at ? { outra: outraGravada(l.outra_mao) } : null,
    pergunta: paga && l.pergunta_pago_at ? { pergunta: l.pergunta, resposta: l.resposta } : null,
  };
}

/** As leituras da mão da pessoa, da mais nova para a mais antiga (até 6). */
export async function maosDoContato(admin: SupabaseClient, orgId: string, contactId: string): Promise<MaoNaTela[]> {
  const { data } = await admin
    .from("area_maos")
    .select(COLUNAS)
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .order("created_at", { ascending: false })
    .limit(6);
  return ((data ?? []) as Linha[]).map(naTela).filter((m): m is MaoNaTela => m !== null);
}

export async function umaMao(admin: SupabaseClient, orgId: string, contactId: string, id: string): Promise<MaoNaTela | null> {
  const { data } = await admin
    .from("area_maos")
    .select(COLUNAS)
    .eq("id", id)
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .maybeSingle();
  return data ? naTela(data as Linha) : null;
}

/** Quantas fotos de mão ela mandou hoje (no fuso da empresa). */
export async function fotosHoje(admin: SupabaseClient, org: { id: string; fuso: string }, contactId: string): Promise<number> {
  const desde = new Date(Date.now() - 36 * 3_600_000).toISOString();
  const { data } = await admin
    .from("area_maos")
    .select("created_at")
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .gte("created_at", desde)
    .limit(50);
  const hoje = diaNoFuso(new Date().toISOString(), org.fuso);
  return ((data ?? []) as Array<{ created_at: string }>).filter((l) => diaNoFuso(l.created_at, org.fuso) === hoje).length;
}

/**
 * A mão da semana do Plano da Semana está livre? Uma leitura por semana (de segunda a domingo, no fuso da empresa)
 * sai INTEIRA para quem está com o plano em dia — as cinco linhas, a síntese e o passo, sem créditos nem Pix. É o
 * primeiro "uau" de quem entra pelo plano (pedido do dono em 03/11/2026), e não custa nada a mais: a leitura das
 * cinco linhas já sai da mesma chamada.
 */
export async function maoDoPlanoLivre(admin: SupabaseClient, org: { id: string; fuso: string }, contactId: string): Promise<boolean> {
  if (!(await temPlanoSemanal(admin, org.id, contactId))) return false;
  const { data } = await admin
    .from("area_maos")
    .select("pago_at")
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .eq("pagamento", PAGAMENTO_DO_PLANO)
    .gte("pago_at", new Date(Date.now() - 8 * 86_400_000).toISOString())
    .limit(5);
  const estaSemana = semanaDaMeditacao(diaNoFuso(new Date().toISOString(), org.fuso));
  return !((data ?? []) as Array<{ pago_at: string }>).some((l) => semanaDaMeditacao(diaNoFuso(l.pago_at, org.fuso)) === estaSemana);
}

export type ResultadoDaFoto =
  | { ok: true; mao: MaoNaTela }
  | { ok: false; motivo: "nao_e_mao" | "indisponivel" };

/** Lê a foto e grava a leitura (ainda não paga). A foto não é guardada em lugar nenhum. */
export async function lerFotoDaMao(
  admin: SupabaseClient,
  org: { id: string; nome: string; titulo: string; fuso: string },
  d: { contactId: string; sessaoId: string; primeiroNome: string; foto: Buffer; mime: string; precoCents: number },
): Promise<ResultadoDaFoto> {
  let lida: Awaited<ReturnType<typeof lerMao>>;
  try {
    lida = await lerMao(getRequestPool(), llmEdgeConfigFromEnv(env), {
      organizationId: org.id,
      contactId: d.contactId,
      empresa: org.titulo || org.nome,
      primeiroNome: d.primeiroNome,
      foto: d.foto,
      mime: d.mime,
      idioma: await idiomaDaAreaOuPortugues(),
    });
  } catch (err) {
    logger.error("[area.mao] leitura não feita", {
      organization_id: org.id,
      motivo: (err instanceof Error ? err.message : String(err)).slice(0, 200),
    });
    return { ok: false, motivo: "indisponivel" };
  }
  if (!lida.ok) {
    if (lida.motivo !== "nao_e_mao") logger.warn("[area.mao] leitura recusada", { organization_id: org.id, motivo: lida.motivo });
    return { ok: false, motivo: lida.motivo === "nao_e_mao" ? "nao_e_mao" : "indisponivel" };
  }
  const { data, error } = await admin
    .from("area_maos")
    .insert({
      organization_id: org.id,
      contact_id: d.contactId,
      leitura: lida.leitura,
      modelo: lida.modelo,
      preco_cents: d.precoCents,
      ...((await maoDoPlanoLivre(admin, org, d.contactId)) ? { pago_at: new Date().toISOString(), pagamento: PAGAMENTO_DO_PLANO } : {}),
    })
    .select(COLUNAS)
    .single();
  const mao = !error && data ? naTela(data as Linha) : null;
  if (!mao) {
    logger.error("[area.mao] leitura não gravada", { organization_id: org.id, motivo: error?.message?.slice(0, 200) });
    return { ok: false, motivo: "indisponivel" };
  }
  await registrarEvento(admin, { organizationId: org.id, contactId: d.contactId, tipo: "mao_lida", sessaoId: d.sessaoId });
  return { ok: true, mao };
}

type Org = { id: string; nome: string; titulo: string };
export type EntregaDoAdicional =
  | { ok: true; mao: MaoNaTela }
  | { ok: false; motivo: "nao_encontrada" | "nao_comprado" | "ja_entregue" | "nao_e_mao" | "indisponivel" };

/** A linha com o adicional pago e ainda não entregue. A IA só é chamada depois desta conferência. */
async function linhaDoAdicional(
  admin: SupabaseClient,
  orgId: string,
  contactId: string,
  id: string,
  pago: "duas_maos_pago_at" | "pergunta_pago_at",
  entregue: "outra_mao" | "resposta",
): Promise<{ ok: true; leitura: LeituraDaMao } | { ok: false; motivo: "nao_encontrada" | "nao_comprado" | "ja_entregue" }> {
  const { data } = await admin.from("area_maos").select(COLUNAS).eq("id", id).eq("organization_id", orgId).eq("contact_id", contactId).maybeSingle();
  const l = data as Linha | null;
  const leitura = l ? lerGravada(l.leitura) : null;
  if (!l || !leitura) return { ok: false, motivo: "nao_encontrada" };
  if (!l.pago_at || !l[pago]) return { ok: false, motivo: "nao_comprado" };
  if (l[entregue] !== null) return { ok: false, motivo: "ja_entregue" };
  return { ok: true, leitura };
}

/**
 * "As duas mãos": lê a foto da outra mão em comparação com a primeira e grava uma vez (`outra_mao is null`).
 * Foto que não é mão ou IA fora do ar não gastam o adicional: ela tenta de novo.
 */
export async function lerOutraFotoDaMao(
  admin: SupabaseClient,
  org: Org,
  d: { contactId: string; sessaoId: string; id: string; primeiroNome: string; foto: Buffer; mime: string },
): Promise<EntregaDoAdicional> {
  const conferida = await linhaDoAdicional(admin, org.id, d.contactId, d.id, "duas_maos_pago_at", "outra_mao");
  if (!conferida.ok) return conferida;
  let lida: Awaited<ReturnType<typeof lerOutraMao>>;
  try {
    lida = await lerOutraMao(getRequestPool(), llmEdgeConfigFromEnv(env), {
      organizationId: org.id,
      contactId: d.contactId,
      empresa: org.titulo || org.nome,
      primeiroNome: d.primeiroNome,
      primeira: conferida.leitura,
      foto: d.foto,
      mime: d.mime,
      idioma: await idiomaDaAreaOuPortugues(),
    });
  } catch (err) {
    logger.error("[area.mao] outra mão não lida", { organization_id: org.id, motivo: (err instanceof Error ? err.message : String(err)).slice(0, 200) });
    return { ok: false, motivo: "indisponivel" };
  }
  if (!lida.ok) {
    if (lida.motivo !== "nao_e_mao") logger.warn("[area.mao] outra mão recusada", { organization_id: org.id, motivo: lida.motivo });
    return { ok: false, motivo: lida.motivo === "nao_e_mao" ? "nao_e_mao" : "indisponivel" };
  }
  const { data, error } = await admin
    .from("area_maos")
    .update({ outra_mao: lida.leitura })
    .eq("id", d.id)
    .eq("organization_id", org.id)
    .eq("contact_id", d.contactId)
    .is("outra_mao", null)
    .select(COLUNAS);
  const mao = !error && data?.[0] ? naTela(data[0] as Linha) : null;
  if (!mao) {
    if (error) logger.error("[area.mao] outra mão não gravada", { organization_id: org.id, motivo: error.message.slice(0, 200) });
    return error ? { ok: false, motivo: "indisponivel" } : { ok: false, motivo: "ja_entregue" };
  }
  await registrarEvento(admin, { organizationId: org.id, contactId: d.contactId, tipo: "mao_lida", sessaoId: d.sessaoId, props: { adicional: "duas_maos" } });
  return { ok: true, mao };
}

/** "Uma pergunta": a IA responde a partir da leitura e a pergunta e a resposta são gravadas juntas, uma vez (`resposta is null`). */
export async function responderPerguntaDaLeitura(
  admin: SupabaseClient,
  org: Org,
  d: { contactId: string; sessaoId: string; id: string; primeiroNome: string; pergunta: string },
): Promise<EntregaDoAdicional> {
  const conferida = await linhaDoAdicional(admin, org.id, d.contactId, d.id, "pergunta_pago_at", "resposta");
  if (!conferida.ok) return conferida;
  let resposta: string | null;
  try {
    resposta = await responderPerguntaDaMao(getRequestPool(), llmEdgeConfigFromEnv(env), {
      organizationId: org.id,
      contactId: d.contactId,
      empresa: org.titulo || org.nome,
      primeiroNome: d.primeiroNome,
      leitura: conferida.leitura,
      pergunta: d.pergunta,
      idioma: await idiomaDaAreaOuPortugues(),
    });
  } catch (err) {
    logger.error("[area.mao] pergunta não respondida", { organization_id: org.id, motivo: (err instanceof Error ? err.message : String(err)).slice(0, 200) });
    return { ok: false, motivo: "indisponivel" };
  }
  if (!resposta) return { ok: false, motivo: "indisponivel" };
  const { data, error } = await admin
    .from("area_maos")
    .update({ pergunta: d.pergunta, resposta })
    .eq("id", d.id)
    .eq("organization_id", org.id)
    .eq("contact_id", d.contactId)
    .is("resposta", null)
    .select(COLUNAS);
  const mao = !error && data?.[0] ? naTela(data[0] as Linha) : null;
  if (!mao) {
    if (error) logger.error("[area.mao] resposta não gravada", { organization_id: org.id, motivo: error.message.slice(0, 200) });
    return error ? { ok: false, motivo: "indisponivel" } : { ok: false, motivo: "ja_entregue" };
  }
  await registrarEvento(admin, { organizationId: org.id, contactId: d.contactId, tipo: "mao_lida", sessaoId: d.sessaoId, props: { adicional: "pergunta" } });
  return { ok: true, mao };
}

const erro = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

/** A resposta HTTP de uma entrega de adicional (a outra mão ou a pergunta). */
export function respostaDaEntrega(r: EntregaDoAdicional): Response {
  if (r.ok) return NextResponse.json({ data: r.mao }, { headers: { "Cache-Control": "no-store" } });
  switch (r.motivo) {
    case "nao_encontrada":
      return NAO_ENCONTRADA();
    case "nao_comprado":
      return erro(402, "nao_comprado", "Este item ainda não foi pago.");
    case "ja_entregue":
      return erro(409, "ja_entregue", "Este item já foi entregue. Recarregue a página para ver.");
    case "nao_e_mao":
      return erro(422, "nao_e_mao", "Não consegui ver as linhas. Tire a foto da palma aberta, de perto, com boa luz.");
    default:
      return erro(503, "indisponivel", "Não foi possível agora. Tente de novo em alguns minutos — o seu item continua guardado.");
  }
}
