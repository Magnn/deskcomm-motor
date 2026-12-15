/**
 * /api/v1/cron/piloto-de-trafego — o piloto de tráfego em modo sombra (docs/features/piloto-de-trafego.md).
 *
 * De hora em hora, para cada organização com `settings.piloto_trafego.modo = "sombra"` e conta padrão
 * de Meta Ads:
 *  1. puxa o histórico de atividades da conta para a linha do tempo (`ads_linha_do_tempo`);
 *  2. uma vez por dia, a partir das 7 h no fuso da organização: monta a ficha viva, guarda as decisões
 *     que o piloto TOMARIA (`ads_piloto_decisoes`, nenhuma executada) e abre o aviso na Central.
 *
 * Idempotente: a linha do tempo é única por chave do evento; a ficha, por conta e dia. Audita só quando
 * houve efeito (linha nova ou ficha nova).
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { lerComparacaoDaConta } from "@/lib/anuncio/comparacao-da-conta";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { decidir, type CampanhaDoPiloto } from "@/lib/piloto/decisoes";
import { montarFicha } from "@/lib/piloto/ficha";
import { daAtividade, mudancaDeVeiculacao, type LinhaDoTempo } from "@/lib/piloto/linha-do-tempo";
import { modoDoPiloto } from "@/lib/piloto/modo";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerAtividadesDaConta, lerCampanhas } from "@/lib/plataformas-de-anuncio/meta/insights";
import { diaNoFuso, lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const HORA_MS = 3_600_000;
/** Primeira leitura (ou depois de muito tempo parado): até 48 h para trás. */
const JANELA_MAXIMA_MS = 48 * HORA_MS;
/** A ficha sai a partir desta hora local: a manhã de quem opera. */
const HORA_DA_FICHA = 7;

type Admin = ReturnType<typeof createAdminClient>;

interface LinhaGuardada {
  ocorrido_em: string;
  evento: string;
  objeto_tipo: string | null;
  objeto_id: string | null;
  objeto_nome: string | null;
  autor: string | null;
  aplicativo: string | null;
  antes: string | null;
  depois: string | null;
  detalhe: Record<string, unknown>;
  chave: string;
  conta_id: string;
}

const daGuardada = (l: LinhaGuardada): LinhaDoTempo => ({
  contaId: l.conta_id, ocorridoEm: l.ocorrido_em, evento: l.evento, objetoTipo: l.objeto_tipo, objetoId: l.objeto_id,
  objetoNome: l.objeto_nome, autor: l.autor, aplicativo: l.aplicativo, antes: l.antes, depois: l.depois, detalhe: l.detalhe, chave: l.chave,
});

/** Passo 1: atividades novas da conta → linha do tempo. Devolve quantas linhas entraram. */
async function puxarLinhaDoTempo(admin: Admin, org: string, token: string, contaId: string, agora: Date): Promise<number> {
  const { data: ultima } = await admin
    .from("ads_linha_do_tempo")
    .select("ocorrido_em")
    .eq("organization_id", org)
    .eq("conta_id", contaId)
    .order("ocorrido_em", { ascending: false })
    .limit(1);
  const ultimaEm = (ultima as { ocorrido_em: string }[] | null)?.[0]?.ocorrido_em;
  // Uma hora de folga para trás: a plataforma às vezes grava o evento com atraso.
  const desde = new Date(Math.max(agora.getTime() - JANELA_MAXIMA_MS, ultimaEm ? new Date(ultimaEm).getTime() - HORA_MS : 0));

  const leitura = await lerAtividadesDaConta(token, contaId, desde);
  if (!leitura.ok) {
    logger.warn("[cron.piloto-de-trafego] atividades não lidas", { org, falha: leitura.falha });
    return 0;
  }
  const linhas = leitura.dados.map((a) => daAtividade(contaId, a)).filter((l): l is LinhaDoTempo => l !== null);
  if (linhas.length === 0) return 0;
  const { data, error } = await admin
    .from("ads_linha_do_tempo")
    .upsert(
      linhas.map((l) => ({
        organization_id: org, conta_id: l.contaId, ocorrido_em: l.ocorridoEm, evento: l.evento, objeto_tipo: l.objetoTipo,
        objeto_id: l.objetoId, objeto_nome: l.objetoNome, autor: l.autor, aplicativo: l.aplicativo, antes: l.antes,
        depois: l.depois, detalhe: l.detalhe, chave: l.chave,
      })),
      { onConflict: "organization_id,chave", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw new Error(`linha do tempo: ${error.message}`);
  return (data ?? []).length;
}

/** Passo 2: a ficha do dia, as decisões em sombra e o aviso. Devolve se abriu a ficha. */
async function fichaDoDia(admin: Admin, org: string, token: string, contaId: string, agora: Date): Promise<boolean> {
  const fuso = await lerFusoDaOrganizacao(admin, org);
  const hora = Number(new Date(agora).toLocaleString("en-US", { timeZone: fuso, hour: "2-digit", hourCycle: "h23" }));
  if (hora < HORA_DA_FICHA) return false;
  const dia = diaNoFuso(agora, fuso);

  const { data: existente } = await admin
    .from("ads_piloto_fichas")
    .select("id")
    .eq("organization_id", org)
    .eq("conta_id", contaId)
    .eq("dia", dia)
    .limit(1);
  if ((existente ?? []).length > 0) return false;

  const falhas: string[] = [];
  const [comparacao, campanhasLidas, linhaRecente] = await Promise.all([
    lerComparacaoDaConta(admin, { org, token, contaId, fuso, agora: agora.getTime() }),
    lerCampanhas(token, contaId),
    admin
      .from("ads_linha_do_tempo")
      .select("conta_id, ocorrido_em, evento, objeto_tipo, objeto_id, objeto_nome, autor, aplicativo, antes, depois, detalhe, chave")
      .eq("organization_id", org)
      .eq("conta_id", contaId)
      .gte("ocorrido_em", new Date(agora.getTime() - 14 * 24 * HORA_MS).toISOString())
      .order("ocorrido_em", { ascending: false })
      .limit(500),
  ]);
  if (!comparacao.ok) {
    // Sem os números, não há decisão: o dia fica sem ficha e a próxima hora tenta de novo.
    logger.warn("[cron.piloto-de-trafego] comparação não lida", { org, falha: comparacao.falha });
    return false;
  }
  if (!campanhasLidas.ok) falhas.push("As campanhas não foram lidas: as decisões de orçamento ficaram de fora hoje.");
  const linhas = ((linhaRecente.data ?? []) as LinhaGuardada[]).map(daGuardada);

  // Desde quando cada campanha está parada: a última "pausou" da linha do tempo.
  const pausadaDesde = new Map<string, string>();
  for (const l of linhas) if (l.objetoId && !pausadaDesde.has(l.objetoId) && mudancaDeVeiculacao(l) === "pausou") pausadaDesde.set(l.objetoId, l.ocorridoEm);
  const campanhas: CampanhaDoPiloto[] = (campanhasLidas.ok ? campanhasLidas.dados : [])
    .filter((c): c is typeof c & { id: string } => Boolean(c.id))
    .map((c) => {
      const ativa = c.effective_status === "ACTIVE";
      const orc = Number(c.daily_budget);
      return {
        id: c.id,
        nome: c.name ?? c.id,
        ativa,
        orcamentoDiarioCents: Number.isFinite(orc) && orc > 0 ? orc : null,
        pausadaDesde: ativa ? null : (pausadaDesde.get(c.id) ?? null),
      };
    });

  const decisoes = decidir({ anuncios: comparacao.dados.anuncios, campanhas, agora });
  const ultimas24h = linhas.filter((l) => new Date(l.ocorridoEm).getTime() >= agora.getTime() - 24 * HORA_MS);
  const montada = montarFicha({
    dia, fuso, recente: comparacao.dados.recente, anuncios: comparacao.dados.anuncios, campanhas, decisoes,
    linhaDoTempo: ultimas24h, falhas,
  });

  // A ficha primeiro: a constraint única por dia é a trava contra duas rodadas simultâneas.
  const { error: erroFicha } = await admin
    .from("ads_piloto_fichas")
    .insert({ organization_id: org, conta_id: contaId, dia, modo: "sombra", ficha: montada.ficha, texto: montada.texto });
  if (erroFicha) {
    if (erroFicha.code === "23505") return false;
    throw new Error(`ficha: ${erroFicha.message}`);
  }
  if (decisoes.length > 0) {
    const { error } = await admin.from("ads_piloto_decisoes").upsert(
      decisoes.map((x) => ({
        organization_id: org, conta_id: contaId, dia, modo: "sombra", objeto_tipo: x.objetoTipo, objeto_id: x.objetoId,
        objeto_nome: x.objetoNome, acao: x.acao, motivo: x.motivo, numeros: x.numeros, executada: false,
      })),
      { onConflict: "organization_id,conta_id,dia,objeto_tipo,objeto_id", ignoreDuplicates: true },
    );
    if (error) throw new Error(`decisões: ${error.message}`);
  }
  const { error: erroAviso } = await admin.from("agent_inbox_items").insert({
    organization_id: org, kind: "other", severity: montada.severidade, title: montada.titulo, body: montada.texto, ref_kind: null, ref_id: null,
  });
  if (erroAviso) throw new Error(`aviso: ${erroAviso.message}`);
  return true;
}

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const agora = new Date();
  let linhasNovas = 0;
  let fichas = 0;
  const { data: orgs, error } = await admin.from("organizations").select("id, settings").not("settings->piloto_trafego", "is", null);
  if (error) {
    logger.error("[cron.piloto-de-trafego] organizações não lidas", { requestId, erro: error.message });
    return fail("internal_error", "piloto de tráfego falhou", 500, { requestId });
  }

  for (const o of (orgs ?? []) as { id: string; settings: unknown }[]) {
    if (modoDoPiloto(o.settings) !== "sombra") continue;
    try {
      const cred = await lerCredencialDeLeitura(admin, o.id, "meta_ads");
      if (!cred.ok || !cred.credencial.contaPadrao) continue;
      const { accessToken: token, contaPadrao: contaId } = cred.credencial;
      linhasNovas += await puxarLinhaDoTempo(admin, o.id, token, contaId, agora);
      if (await fichaDoDia(admin, o.id, token, contaId, agora)) fichas += 1;
    } catch (err) {
      // Uma organização com problema não derruba as outras.
      logger.error("[cron.piloto-de-trafego] organização falhou", { requestId, org: o.id, erro: err instanceof Error ? err.message : String(err) });
    }
  }

  if (linhasNovas > 0 || fichas > 0) {
    void audit({ action: "cron.piloto_de_trafego", requestId, bypassedRls: true, metadata: { linhas_novas: linhasNovas, fichas } });
  }
  return ok({ linhas_novas: linhasNovas, fichas }, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
