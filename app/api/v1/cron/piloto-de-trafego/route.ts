/**
 * /api/v1/cron/piloto-de-trafego — o piloto de tráfego em modo sombra (docs/features/piloto-de-trafego.md).
 *
 * De hora em hora, para cada organização com `settings.piloto_trafego.modo` em "sombra" ou "copiloto" e conta padrão
 * de Meta Ads:
 *  1. puxa o histórico de atividades da conta para a linha do tempo (`ads_linha_do_tempo`);
 *  2. julga as decisões de 8 dias atrás ou mais pelos 7 dias que vieram depois delas (laço de retorno);
 *  3. uma vez por dia, a partir das 7 h no fuso da organização: monta a ficha viva (com a taxa de acerto
 *     e, uma vez por semana, o teste nos últimos 60 dias), guarda as decisões que o piloto TOMARIA
 *     (`ads_piloto_decisoes`, nenhuma executada), abre o aviso na Central e manda a carta ao WhatsApp
 *     da equipe (o destino de "aviso ao suporte"); carta adiada pelo ritmo do número sai na hora seguinte.
 *
 *  4. com o laboratório ligado (`settings.piloto_trafego.laboratorio`), a rodada da fase 4 (`lib/piloto/laboratorio-rodada.ts`):
 *     acompanha e julga os testes de criativo e abre no máximo um por hora, sempre com a variação PAUSADA.
 *  Na ficha, a fase 3 (`lib/piloto/momento.ts`): o dia no calendário do dinheiro (livro de vendas) e a capacidade dos
 *  números seguram decisão de verba que o dia ou o atendimento desaconselham.
 *
 *  No copiloto (fase 2, `lib/piloto/copiloto.ts`), as travas de assentamento (72 h), teto diário e memória do dono
 *  (recusas dos últimos 7 dias) seguram a proposta antes de ela chegar à pessoa, que aprova na tela do piloto.
 *
 * Idempotente: a linha do tempo é única por chave do evento; a ficha, por conta e dia. Audita só quando
 * houve efeito (linha nova ou ficha nova).
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { capacidadeDeHoje } from "@/lib/anuncio/capacidade-de-hoje";
import { lerComparacaoDaConta } from "@/lib/anuncio/comparacao-da-conta";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { enviarWhatsappDaEquipe } from "@/lib/escalacao/alerta-de-risco.producao";
import { avaliar, DIAS_DE_AVALIACAO, taxaDeAcerto } from "@/lib/piloto/avaliacao";
import { decidir, type CampanhaDoPiloto } from "@/lib/piloto/decisoes";
import { montarFicha, textoDaCarta, type Ficha } from "@/lib/piloto/ficha";
import { daAtividade, mudancaDeVeiculacao, type LinhaDoTempo } from "@/lib/piloto/linha-do-tempo";
import { rodadaDoLaboratorio } from "@/lib/piloto/laboratorio-rodada";
import { aplicarMomento, capacidadeAguenta, DIAS_DO_CALENDARIO, forcaDosDias, momentoDoDia } from "@/lib/piloto/momento";
import { aplicarTravas, DIAS_DE_MEMORIA_DA_RECUSA, type RecusaDoDono } from "@/lib/piloto/copiloto";
import { cartaLigada, laboratorioLigado, modoDoPiloto, tetoDiarioCents, type ModoDoPiloto } from "@/lib/piloto/modo";
import { funilDe, resultadoDepois, rodarTesteHistorico, somaDias, type TesteHistorico } from "@/lib/piloto/teste-historico";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { lerAnunciosComCompras, lerAtividadesDaConta, lerCampanhas } from "@/lib/plataformas-de-anuncio/meta/insights";
import { diaNoFuso, lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
// A variação do laboratório é uma geração longa de IA.
export const maxDuration = 300;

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

/** Passo 2: julga as decisões cujos 7 dias seguintes já fecharam. Devolve quantas julgou. */
async function avaliarPendentes(admin: Admin, org: string, token: string, contaId: string, hoje: string): Promise<number> {
  const { data } = await admin
    .from("ads_piloto_decisoes")
    .select("id, dia, objeto_tipo, objeto_id, acao, numeros")
    .eq("organization_id", org)
    .eq("conta_id", contaId)
    .is("avaliada_em", null)
    .lte("dia", somaDias(hoje, -(DIAS_DE_AVALIACAO + 1)))
    .order("dia")
    .limit(300);
  const pendentes = (data ?? []) as { id: string; dia: string; objeto_tipo: "anuncio" | "campanha"; objeto_id: string; acao: string; numeros: Record<string, unknown> }[];
  let julgadas = 0;
  for (const d of [...new Set(pendentes.map((p) => p.dia))]) {
    const fim = somaDias(d, DIAS_DE_AVALIACAO - 1);
    const [depois, funil] = await Promise.all([lerAnunciosComCompras(token, contaId, { de: d, ate: fim }), funilDe(admin, org, d, somaDias(fim, 1))]);
    if (!depois.ok || !funil) continue;
    for (const p of pendentes.filter((x) => x.dia === d)) {
      const r = resultadoDepois({ objetoTipo: p.objeto_tipo, objetoId: p.objeto_id }, depois.dados, funil);
      const { error } = await admin
        .from("ads_piloto_decisoes")
        .update({
          avaliada_em: new Date().toISOString(),
          acertou: avaliar(p.acao, r),
          numeros: { ...p.numeros, depois_gasto_cents: r?.gastoCents ?? 0, depois_receita_cents: r?.receitaCents ?? 0 },
        })
        .eq("organization_id", org)
        .eq("id", p.id);
      if (!error) julgadas += 1;
    }
  }
  return julgadas;
}

/** O teste nos 60 dias: reaproveita o da última semana; senão, roda de novo. */
async function testeDaSemana(admin: Admin, org: string, token: string, contaId: string, ontem: string, agora: Date): Promise<TesteHistorico | null> {
  const { data } = await admin
    .from("ads_piloto_fichas")
    .select("ficha")
    .eq("organization_id", org)
    .eq("conta_id", contaId)
    .order("dia", { ascending: false })
    .limit(7);
  for (const f of (data ?? []) as { ficha: Partial<Ficha> }[]) {
    const t = f.ficha.testeHistorico;
    if (t && agora.getTime() - new Date(t.rodadoEm).getTime() < 7 * 24 * HORA_MS) return t;
  }
  const t = await rodarTesteHistorico(admin, { org, token, contaId, ontem });
  if (!t) logger.warn("[cron.piloto-de-trafego] teste no histórico não rodou", { org });
  return t;
}

/** Receita por dia (no fuso) desde `de`, para o calendário do dinheiro. Paginado: o PostgREST corta em 1.000 linhas. */
async function vendasPorDia(admin: Admin, org: string, fuso: string, de: string): Promise<Map<string, number> | null> {
  const porDia = new Map<string, number>();
  for (let pagina = 0; pagina < 30; pagina += 1) {
    const { data, error } = await admin
      .from("revenue_ledger")
      .select("amount_cents, occurred_at")
      .eq("organization_id", org)
      .eq("event_type", "charge")
      .gt("amount_cents", 0)
      .gte("occurred_at", `${de}T00:00:00Z`)
      .order("occurred_at")
      .range(pagina * 1000, pagina * 1000 + 999);
    if (error) return null;
    const linhas = (data ?? []) as { amount_cents: number; occurred_at: string }[];
    for (const v of linhas) {
      const d = diaNoFuso(new Date(v.occurred_at), fuso);
      porDia.set(d, (porDia.get(d) ?? 0) + v.amount_cents);
    }
    if (linhas.length < 1000) return porDia;
  }
  return porDia;
}

/** A carta no WhatsApp da equipe, e o desfecho gravado na ficha (adiada sai na próxima hora). */
async function mandarCarta(admin: Admin, org: string, fichaId: string, ficha: Ficha): Promise<void> {
  const desfecho = await enviarWhatsappDaEquipe(admin, org, textoDaCarta(ficha)).catch(() => "falhou" as const);
  await admin.from("ads_piloto_fichas").update({ ficha: { ...ficha, carta: desfecho } }).eq("organization_id", org).eq("id", fichaId);
}

/** Passo 3: a ficha do dia, as decisões em sombra e o aviso. Devolve se abriu a ficha. */
async function fichaDoDia(
  admin: Admin, org: string, token: string, contaId: string, agora: Date, carta: boolean, modo: Exclude<ModoDoPiloto, "desligado">, teto: number | null,
): Promise<boolean> {
  const fuso = await lerFusoDaOrganizacao(admin, org);
  const hora = Number(new Date(agora).toLocaleString("en-US", { timeZone: fuso, hour: "2-digit", hourCycle: "h23" }));
  if (hora < HORA_DA_FICHA) return false;
  const dia = diaNoFuso(agora, fuso);

  const { data: existente } = await admin
    .from("ads_piloto_fichas")
    .select("id, ficha")
    .eq("organization_id", org)
    .eq("conta_id", contaId)
    .eq("dia", dia)
    .limit(1);
  const jaFeita = (existente as { id: string; ficha: Ficha }[] | null)?.[0];
  if (jaFeita) {
    if (carta && jaFeita.ficha.carta === "adiado") await mandarCarta(admin, org, jaFeita.id, jaFeita.ficha);
    return false;
  }

  const falhas: string[] = [];
  const deCalendario = somaDias(dia, -DIAS_DO_CALENDARIO);
  const [comparacao, campanhasLidas, linhaRecente, julgadas, teste, vendas, capacidade] = await Promise.all([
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
    admin
      .from("ads_piloto_decisoes")
      .select("acertou")
      .eq("organization_id", org)
      .eq("conta_id", contaId)
      .not("acertou", "is", null)
      .gte("dia", somaDias(dia, -60)),
    testeDaSemana(admin, org, token, contaId, somaDias(dia, -1), agora),
    vendasPorDia(admin, org, fuso, deCalendario),
    capacidadeDeHoje(admin, org).catch(() => null),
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

  // Fase 3: o dia no calendário do dinheiro e a capacidade dos números seguram decisão de verba.
  const forca = vendas ? forcaDosDias(vendas, deCalendario, somaDias(dia, -1)) : null;
  const momento = forca ? momentoDoDia(forca, dia) : null;
  const leadsPorDia = comparacao.dados.anuncios.reduce((s, a) => s + a.recente.leads, 0) / 14;
  const aguenta = capacidadeAguenta(capacidade, leadsPorDia);
  const peloMomento = aplicarMomento(decidir({ anuncios: comparacao.dados.anuncios, campanhas, agora }), { momento, capacidade: aguenta });

  // Fase 2: assentamento, teto e memória do dono. Valem nos dois modos — a taxa de acerto do sombra mede o que o
  // copiloto proporia de fato.
  const ultimaMudanca = new Map<string, string>();
  for (const l of linhas) if (l.objetoId && !ultimaMudanca.has(l.objetoId)) ultimaMudanca.set(l.objetoId, l.ocorridoEm);
  const { data: recusadas } = await admin
    .from("ads_piloto_decisoes")
    .select("objeto_id, acao, recusada_em, motivo_da_recusa")
    .eq("organization_id", org)
    .eq("conta_id", contaId)
    .gte("recusada_em", new Date(agora.getTime() - DIAS_DE_MEMORIA_DA_RECUSA * 24 * HORA_MS).toISOString());
  const recusas: RecusaDoDono[] = ((recusadas ?? []) as { objeto_id: string; acao: string; recusada_em: string; motivo_da_recusa: string | null }[]).map((x) => ({
    objetoId: x.objeto_id, acao: x.acao, recusadaEm: x.recusada_em, motivo: x.motivo_da_recusa,
  }));
  const pelasTravas = aplicarTravas(peloMomento.decisoes, {
    agora, ultimaMudanca, recusas, tetoDiarioCents: teto,
    orcamentoLigadoCents: campanhas.filter((c) => c.ativa).reduce((s, c) => s + (c.orcamentoDiarioCents ?? 0), 0),
  });
  const decisoes = pelasTravas.decisoes;
  const seguradas = [...peloMomento.seguradas, ...pelasTravas.seguradas];
  const ultimas24h = linhas.filter((l) => new Date(l.ocorridoEm).getTime() >= agora.getTime() - 24 * HORA_MS);
  const montada = montarFicha({
    dia, fuso, recente: comparacao.dados.recente, anuncios: comparacao.dados.anuncios, campanhas, decisoes,
    linhaDoTempo: ultimas24h, falhas,
    acerto: taxaDeAcerto(((julgadas.data ?? []) as { acertou: boolean | null }[]).map((x) => x.acertou)),
    testeHistorico: teste,
    momento: momento?.frase ?? null,
    capacidade: aguenta?.frase ?? null,
    seguradas,
    modo,
  });

  // A ficha primeiro: a constraint única por dia é a trava contra duas rodadas simultâneas.
  const { data: inserida, error: erroFicha } = await admin
    .from("ads_piloto_fichas")
    .insert({ organization_id: org, conta_id: contaId, dia, modo, ficha: montada.ficha, texto: montada.texto })
    .select("id")
    .single();
  if (erroFicha) {
    if (erroFicha.code === "23505") return false;
    throw new Error(`ficha: ${erroFicha.message}`);
  }
  if (decisoes.length > 0) {
    const { error } = await admin.from("ads_piloto_decisoes").upsert(
      decisoes.map((x) => ({
        organization_id: org, conta_id: contaId, dia, modo, objeto_tipo: x.objetoTipo, objeto_id: x.objetoId,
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
  if (carta && inserida) await mandarCarta(admin, org, (inserida as { id: string }).id, montada.ficha);
  return true;
}

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });

  const admin = createAdminClient();
  const agora = new Date();
  let linhasNovas = 0;
  let fichas = 0;
  let julgadas = 0;
  let testesAbertos = 0;
  let testesMudaram = 0;
  const { data: orgs, error } = await admin.from("organizations").select("id, settings").not("settings->piloto_trafego", "is", null);
  if (error) {
    logger.error("[cron.piloto-de-trafego] organizações não lidas", { requestId, erro: error.message });
    return fail("internal_error", "piloto de tráfego falhou", 500, { requestId });
  }

  for (const o of (orgs ?? []) as { id: string; settings: unknown }[]) {
    const modo = modoDoPiloto(o.settings);
    if (modo === "desligado") continue;
    try {
      const cred = await lerCredencialDeLeitura(admin, o.id, "meta_ads");
      if (!cred.ok || !cred.credencial.contaPadrao) continue;
      const { accessToken: token, contaPadrao: contaId } = cred.credencial;
      linhasNovas += await puxarLinhaDoTempo(admin, o.id, token, contaId, agora);
      const fuso = await lerFusoDaOrganizacao(admin, o.id);
      julgadas += await avaliarPendentes(admin, o.id, token, contaId, diaNoFuso(agora, fuso));
      if (await fichaDoDia(admin, o.id, token, contaId, agora, cartaLigada(o.settings), modo, tetoDiarioCents(o.settings))) fichas += 1;
      if (laboratorioLigado(o.settings)) {
        const lab = await rodadaDoLaboratorio(admin, { org: o.id, token, contaId, fuso, agora });
        testesAbertos += lab.abertos;
        testesMudaram += lab.mudaram;
      }
    } catch (err) {
      // Uma organização com problema não derruba as outras.
      logger.error("[cron.piloto-de-trafego] organização falhou", { requestId, org: o.id, erro: err instanceof Error ? err.message : String(err) });
    }
  }

  const resumo = { linhas_novas: linhasNovas, fichas, decisoes_julgadas: julgadas, testes_abertos: testesAbertos, testes_mudaram: testesMudaram };
  if (Object.values(resumo).some((n) => n > 0)) {
    void audit({ action: "cron.piloto_de_trafego", requestId, bypassedRls: true, metadata: resumo });
  }
  return ok(resumo, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
