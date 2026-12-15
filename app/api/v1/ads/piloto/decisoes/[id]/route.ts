/**
 * POST /api/v1/ads/piloto/decisoes/[id] (admin) — o copiloto do piloto de tráfego (fase 2): a pessoa aprova, recusa
 * ou desfaz a proposta do dia. Corpo: `{ "acao": "aprovar" | "recusar" | "desfazer", "motivo"?: "..." }`.
 *
 *  - aprovar: só proposta DE HOJE, com o piloto em modo copiloto; executa na Meta pelas mesmas regras do painel
 *    (subida até 20% sobre o valor que a proposta viu — se alguém mexeu desde então, recusa; anúncio só da conta
 *    conectada). A proposta é reservada antes (executada_em) para um clique duplo não executar duas vezes;
 *  - recusar: grava o motivo — a memória do dono (`lib/piloto/copiloto.ts`) não repete a proposta por 7 dias;
 *  - desfazer: em até 24 h, volta o orçamento ou reativa o anúncio.
 * Toda mudança na conta é auditada com o antes e o depois.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { EXECUTAVEIS, podeDesfazer } from "@/lib/piloto/copiloto";
import { modoDoPiloto } from "@/lib/piloto/modo";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { ErroNaMeta } from "@/lib/plataformas-de-anuncio/meta/anuncio-com-texto-novo";
import { listarContas } from "@/lib/plataformas-de-anuncio/meta/insights";
import { appDoMetaAds } from "@/lib/plataformas-de-anuncio/meta/login";
import { inspecionarToken } from "@/lib/plataformas-de-anuncio/meta/token";
import { gravarOrcamentoDaCampanha, lerCampanha, mudarOrcamentoDaCampanha } from "@/lib/plataformas-de-anuncio/meta/veiculacao-da-campanha";
import { mudarStatusDoAnuncio } from "@/lib/plataformas-de-anuncio/meta/veiculacao-do-anuncio";
import { diaNoFuso, lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaSemConexao } from "../../../meta/_falha";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const corpoSchema = z.object({ acao: z.enum(["aprovar", "recusar", "desfazer"]), motivo: z.string().trim().max(300).optional() }).strict();

interface Decisao {
  id: string;
  dia: string;
  conta_id: string;
  objeto_id: string;
  objeto_nome: string | null;
  acao: string;
  numeros: Record<string, unknown>;
  executada_em: string | null;
  recusada_em: string | null;
  desfeita_em: string | null;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "ads_piloto" });
  if (!authz.ok) return authz.response;
  const org = authz.org.orgId;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return fail("not_found", "Proposta não encontrada.", 404, { requestId });
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Dados inválidos.", 422, { requestId });

  const admin = createAdminClient();
  const { data } = await admin
    .from("ads_piloto_decisoes")
    .select("id, dia, conta_id, objeto_id, objeto_nome, acao, numeros, executada_em, recusada_em, desfeita_em")
    .eq("organization_id", org)
    .eq("id", id)
    .maybeSingle();
  const d = data as Decisao | null;
  if (!d) return fail("not_found", "Proposta não encontrada.", 404, { requestId });
  const agora = new Date();
  const registrar = (acao: "executada" | "recusada" | "desfeita", metadata: Record<string, unknown>) =>
    audit({ action: `ads.piloto_${acao}`, actorUserId: authz.user.id, organizationId: org, resourceType: "ads_piloto_decisao", resourceId: id, requestId, metadata: { acao_do_piloto: d.acao, objeto_id: d.objeto_id, ...metadata } });

  if (corpo.data.acao === "recusar") {
    if (d.executada_em || d.recusada_em) return fail("conflict", "Essa proposta já foi decidida.", 409, { requestId });
    const { error } = await admin
      .from("ads_piloto_decisoes")
      .update({ recusada_em: agora.toISOString(), recusada_por: authz.user.id, motivo_da_recusa: corpo.data.motivo || null })
      .eq("organization_id", org)
      .eq("id", id)
      .is("executada_em", null);
    if (error) return fail("internal_error", "Erro ao salvar.", 500, { requestId });
    void registrar("recusada", { motivo: corpo.data.motivo ?? null });
    return ok({ estado: "recusada" }, { requestId });
  }

  const { data: o } = await admin.from("organizations").select("settings").eq("id", org).maybeSingle();
  if (modoDoPiloto((o as { settings?: unknown } | null)?.settings) !== "copiloto") {
    return fail("unprocessable", "O piloto não está em modo copiloto.", 422, { requestId });
  }
  const cred = await lerCredencialDeLeitura(admin, org, "meta_ads");
  if (!cred.ok) return respostaSemConexao(cred.motivo, { requestId });
  const token = cred.credencial.accessToken;
  if (cred.credencial.contaPadrao !== d.conta_id) return fail("conflict", "A conta conectada mudou desde a proposta.", 409, { requestId });

  const app = await appDoMetaAds(org);
  const mudarOrcamento = async (antes: number, depois: number) => {
    if (!app) throw new ErroNaMeta("O login de anúncios não está configurado nesta instalação.");
    const r = await mudarOrcamentoDaCampanha(
      {
        inspecionar: async () => {
          const i = await inspecionarToken({ appId: app.appId, appSecret: app.appSecret, token });
          return { escopos: i.escopos, contasConcedidas: i.contasConcedidas };
        },
        contasAlcancadas: async () => {
          const contas = await listarContas(token, org);
          return contas.ok ? contas.dados.map((c) => c.id) : [];
        },
        lerCampanha: (campanhaId) => lerCampanha(token, campanhaId),
        gravarOrcamento: (campanhaId, cents) => gravarOrcamentoDaCampanha(token, campanhaId, cents),
      },
      { campanhaId: d.objeto_id, antesCents: antes, depoisCents: depois },
    );
    if (!r.ok) throw new ErroNaMeta(r.motivo === "orcamento_mudou" ? "O orçamento mudou desde a proposta: alguém mexeu na campanha." : `A Meta recusou (${r.motivo}).`);
  };
  const antes = num(d.numeros.orcamento_diario_cents);
  const novo = num(d.numeros.orcamento_novo_cents);

  if (corpo.data.acao === "desfazer") {
    if (!podeDesfazer(d.acao, d.executada_em, d.desfeita_em, agora)) return fail("unprocessable", "Essa mudança não pode mais ser desfeita aqui.", 422, { requestId });
    try {
      if (d.acao === "subir_orcamento" && antes !== null && novo !== null) await mudarOrcamento(novo, antes);
      else if (d.acao === "pausar_anuncio") await mudarStatusDoAnuncio(token, { contaPadrao: d.conta_id, adId: d.objeto_id, status: "ACTIVE" });
      else return fail("unprocessable", "Essa mudança não pode ser desfeita aqui.", 422, { requestId });
    } catch (err) {
      if (err instanceof ErroNaMeta) return fail("unprocessable", err.message, 422, { requestId });
      throw err;
    }
    await admin.from("ads_piloto_decisoes").update({ desfeita_em: agora.toISOString() }).eq("organization_id", org).eq("id", id);
    void registrar("desfeita", { antes_cents: novo, depois_cents: antes });
    return ok({ estado: "desfeita" }, { requestId });
  }

  // aprovar
  if (!(EXECUTAVEIS as readonly string[]).includes(d.acao)) return fail("unprocessable", "Essa proposta não muda nada na conta.", 422, { requestId });
  if (d.dia !== diaNoFuso(agora, await lerFusoDaOrganizacao(admin, org))) return fail("unprocessable", "Só a proposta de hoje pode ser aprovada: os números de ontem já mudaram.", 422, { requestId });
  const { data: reservada } = await admin
    .from("ads_piloto_decisoes")
    .update({ executada_em: agora.toISOString(), executada_por: authz.user.id, erro_da_execucao: null })
    .eq("organization_id", org)
    .eq("id", id)
    .is("executada_em", null)
    .is("recusada_em", null)
    .select("id");
  if (!reservada?.length) return fail("conflict", "Essa proposta já foi decidida.", 409, { requestId });
  try {
    if (d.acao === "pausar_anuncio") await mudarStatusDoAnuncio(token, { contaPadrao: d.conta_id, adId: d.objeto_id, status: "PAUSED" });
    else if (antes !== null && novo !== null) await mudarOrcamento(antes, novo);
    else throw new ErroNaMeta("A proposta não tem o orçamento: o da campanha mora nos conjuntos.");
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : String(err);
    await admin.from("ads_piloto_decisoes").update({ executada_em: null, executada_por: null, erro_da_execucao: msg }).eq("organization_id", org).eq("id", id);
    if (err instanceof ErroNaMeta) return fail("unprocessable", msg, 422, { requestId });
    throw err;
  }
  await admin.from("ads_piloto_decisoes").update({ executada: true, modo: "copiloto" }).eq("organization_id", org).eq("id", id);
  void registrar("executada", { antes_cents: antes, depois_cents: novo });
  return ok({ estado: "executada" }, { requestId });
}
