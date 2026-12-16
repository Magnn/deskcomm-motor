/**
 * A AGENTE APRENDE SOZINHA: teste A/B do roteiro, decidido pela receita. Decisão do dono, 01/12/2026
 * ("deixar a cigana autônoma ... pra ela bater a meta financeira do dia").
 *
 * O aprendizado com vendas (`vendas.ts`) tira lições das conversas que viraram compra, mas só as
 * PROPÕE, e a fila parou com propostas que ninguém aplicou. Com `config.aprendizado.automatico` no
 * agente, cada rodada:
 *
 *  1. sem experimento rodando: pede lições novas, cria uma versão DESAFIANTE (a versão no ar + as
 *     lições no fim, pelo mesmo trecho de `apply-proposal.ts`) e abre o experimento;
 *  2. no turno, todo contato que CHEGOU depois do início cai num braço por sorteio fixo
 *     (`bracoDoContato`); a desafiante atende só o braço dela, a campeã o resto. Quem já estava em
 *     conversa não troca de roteiro no meio;
 *  3. com contatos maduros (72 h depois do primeiro turno) suficientes, compara a receita por contato
 *     dos dois braços por reamostragem (`avaliar`): promove a desafiante quando ela ganha com
 *     confiança, descarta quando perde, e descarta no prazo quando não se decide — empate fica com
 *     quem já estava no ar.
 *
 * As travas das lições (sem desconto, sem promessa, sem urgência, sem terceiros) continuam em
 * `vendas.ts`. A promoção marca as propostas como aplicadas com a versão anterior, então o "desfazer"
 * da tela de propostas continua valendo. Se alguém publicar outra versão no meio, o experimento é
 * abandonado: a régua mudou.
 */
import { createHash } from 'node:crypto';

import type pg from 'pg';

import { composeAppliedPrompt } from '@/lib/ai/apply-proposal';
import { criarVersaoAPartirDe } from '@/lib/ai/agents/clonar-versao';
import { publishAgentVersion } from '@/lib/ai/agents/publish';
import { createAdminClient } from '@/lib/supabase/admin';

import type { LlmEdgeConfig } from '../edge/llm/run-model-call';
import type { Logger } from '../obs/logger';
import { aprenderComVendas } from './vendas';

export const REGRA_DO_EXPERIMENTO = {
  /** Receita conta até este tempo depois do primeiro turno; antes disso o contato não está maduro. */
  maturacaoHoras: 72,
  /** Contatos maduros por braço para promover. */
  minimoPorBraco: 120,
  /** Com isto por braço já dá para PARAR uma desafiante que está perdendo dinheiro. */
  minimoParaPararCedo: 60,
  /** P(desafiante > campeã) para promover. */
  probParaPromover: 0.9,
  /** P(desafiante > campeã) abaixo disto: ela está pior, sai. */
  probParaDescartar: 0.1,
  /** Sem decisão neste prazo, fica a campeã. */
  maximoDias: 12,
  /** Depois de uma rodada sem lição, quanto esperar para pedir de novo. */
  horasEntreTentativas: 20,
  reamostras: 2000,
} as const;

export type Braco = 'champion' | 'challenger';

/** Sorteio fixo por contato: o mesmo contato cai sempre no mesmo braço do mesmo experimento. Pura. */
export function bracoDoContato(experimentId: string, contactId: string): Braco {
  const h = createHash('sha256').update(`${experimentId}:${contactId}`).digest();
  return (h[0]! & 1) === 0 ? 'champion' : 'challenger';
}

/** Gerador determinístico (mulberry32): a mesma amostra dá sempre a mesma decisão. Pura. */
function gerador(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const media = (v: readonly number[]) => (v.length === 0 ? 0 : v.reduce((s, x) => s + x, 0) / v.length);

/** P(média da desafiante > média da campeã), por reamostragem dos dois braços. Pura. */
export function probDesafianteMelhor(
  campea: readonly number[],
  desafiante: readonly number[],
  reamostras: number = REGRA_DO_EXPERIMENTO.reamostras,
): number {
  if (campea.length === 0 || desafiante.length === 0) return 0.5;
  const rnd = gerador(campea.length * 7919 + desafiante.length * 104729);
  const reamostra = (v: readonly number[]) => {
    let s = 0;
    for (let i = 0; i < v.length; i += 1) s += v[Math.floor(rnd() * v.length)]!;
    return s / v.length;
  };
  let ganhou = 0;
  for (let i = 0; i < reamostras; i += 1) {
    const d = reamostra(desafiante);
    const c = reamostra(campea);
    if (d > c) ganhou += 1;
    else if (d === c) ganhou += 0.5;
  }
  return ganhou / reamostras;
}

export interface Avaliacao {
  decisao: 'promover' | 'descartar' | 'seguir';
  motivo: string;
  n_campea: number;
  n_desafiante: number;
  /** Receita média por contato, em centavos. */
  media_campea: number;
  media_desafiante: number;
  prob_desafiante_melhor: number;
}

/** A decisão do experimento, com a receita (centavos) de cada contato maduro por braço. Pura. */
export function avaliar(campea: readonly number[], desafiante: readonly number[], diasCorridos: number): Avaliacao {
  const r = REGRA_DO_EXPERIMENTO;
  const nMin = Math.min(campea.length, desafiante.length);
  const prob = nMin >= r.minimoParaPararCedo ? probDesafianteMelhor(campea, desafiante) : 0.5;
  const base = {
    n_campea: campea.length,
    n_desafiante: desafiante.length,
    media_campea: Math.round(media(campea)),
    media_desafiante: Math.round(media(desafiante)),
    prob_desafiante_melhor: Math.round(prob * 1000) / 1000,
  };
  if (nMin >= r.minimoParaPararCedo && prob <= r.probParaDescartar)
    return { decisao: 'descartar', motivo: 'desafiante_pior', ...base };
  if (nMin >= r.minimoPorBraco && prob >= r.probParaPromover)
    return { decisao: 'promover', motivo: 'desafiante_melhor', ...base };
  if (diasCorridos >= r.maximoDias) return { decisao: 'descartar', motivo: 'sem_decisao_no_prazo', ...base };
  return { decisao: 'seguir', motivo: nMin < r.minimoPorBraco ? 'amostra_pequena' : 'ainda_incerto', ...base };
}

// ─── O turno ─────────────────────────────────────────────────────────────────────────────────────

/**
 * A versão que atende ESTE contato: a desafiante quando ele caiu no braço dela, senão `null` (fica a
 * publicada). Grava o braço no primeiro turno. Só entra quem chegou depois do início do experimento.
 */
export async function versaoDoExperimento(
  db: pg.Pool,
  p: { organizationId: string; agentId: string; contactId: string },
): Promise<string | null> {
  const { rows } = await db.query<{ id: string; challenger_version_id: string }>(
    `select e.id, e.challenger_version_id
       from agent_experiments e
       join ai_agents a on a.id = e.agent_id and a.published_version_id = e.champion_version_id
       join contacts c on c.organization_id = e.organization_id and c.id = $3 and c.created_at >= e.started_at
      where e.organization_id = $1 and e.agent_id = $2 and e.status = 'running'
        -- Quem escreve de fora do Brasil (campanha do exterior, 16/12/2026) tem preço e moeda próprios: fica fora do
        -- teste, senão mistura o resultado. Mesma regra de \`preco-internacional.ts\`: só o \`+DDI\` conta.
        and not (coalesce(c.phone_number, '') like '+%' and coalesce(c.phone_number, '') not like '+55%')`,
    [p.organizationId, p.agentId, p.contactId],
  );
  const e = rows[0];
  if (!e) return null;
  const braco = bracoDoContato(e.id, p.contactId);
  await db.query(
    `insert into agent_experiment_contacts (experiment_id, contact_id, organization_id, arm)
     values ($1, $2, $3, $4) on conflict do nothing`,
    [e.id, p.contactId, p.organizationId, braco],
  );
  return braco === 'challenger' ? e.challenger_version_id : null;
}

// ─── A rodada ────────────────────────────────────────────────────────────────────────────────────

interface AgenteAutomatico {
  organization_id: string;
  agent_id: string;
  published_version_id: string;
}

interface ExperimentoRodando {
  id: string;
  champion_version_id: string;
  challenger_version_id: string;
  proposal_ids: string[];
  started_at: Date;
}

async function avisar(db: pg.Pool, org: string, severidade: 'info' | 'warn', titulo: string, corpo: string) {
  await db.query(
    `insert into agent_inbox_items (organization_id, kind, severity, title, body) values ($1, 'other', $2, $3, $4)`,
    [org, severidade, titulo, corpo],
  );
}

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Receita (centavos, cobranças menos estornos) de cada contato maduro, por braço. */
async function receitaPorBraco(db: pg.Pool, org: string, experimentId: string) {
  const { rows } = await db.query<{ arm: Braco; receita: string }>(
    `select ec.arm, coalesce(sum(case when r.event_type = 'charge' then r.amount_cents
                                      when r.event_type in ('refund', 'chargeback') then -r.amount_cents
                                      else 0 end), 0) as receita
       from agent_experiment_contacts ec
       left join revenue_ledger r
         on r.organization_id = ec.organization_id and r.contact_id = ec.contact_id
        and r.occurred_at >= ec.assigned_at
        and r.occurred_at < ec.assigned_at + make_interval(hours => $3)
      where ec.organization_id = $1 and ec.experiment_id = $2
        and ec.assigned_at < now() - make_interval(hours => $3)
      group by ec.experiment_id, ec.contact_id, ec.arm`,
    [org, experimentId, REGRA_DO_EXPERIMENTO.maturacaoHoras],
  );
  const campea: number[] = [];
  const desafiante: number[] = [];
  for (const r of rows) (r.arm === 'challenger' ? desafiante : campea).push(Number(r.receita));
  return { campea, desafiante };
}

async function encerrar(db: pg.Pool, id: string, status: string, result: Record<string, unknown>) {
  await db.query(
    `update agent_experiments set status = $2, ended_at = now(), result = result || $3::jsonb where id = $1 and status = 'running'`,
    [id, status, JSON.stringify(result)],
  );
}

async function avaliarRodando(db: pg.Pool, ag: AgenteAutomatico, e: ExperimentoRodando, log: Logger) {
  if (ag.published_version_id !== e.champion_version_id) {
    await encerrar(db, e.id, 'abandoned', { motivo: 'outra_versao_publicada' });
    log.info('experimento abandonado: outra versão foi publicada', { experiment_id: e.id });
    return;
  }
  const { campea, desafiante } = await receitaPorBraco(db, ag.organization_id, e.id);
  const dias = (Date.now() - e.started_at.getTime()) / 86_400_000;
  const a = avaliar(campea, desafiante, dias);
  log.info('experimento avaliado', { experiment_id: e.id, ...a });
  if (a.decisao === 'seguir') {
    await db.query(`update agent_experiments set result = $2::jsonb where id = $1`, [e.id, JSON.stringify(a)]);
    return;
  }
  const resumo =
    `Por contato em ${REGRA_DO_EXPERIMENTO.maturacaoHoras} h: versão nova ${reais(a.media_desafiante)} (${a.n_desafiante} contatos) ` +
    `contra ${reais(a.media_campea)} da versão no ar (${a.n_campea}). Chance de a nova ser melhor: ${Math.round(a.prob_desafiante_melhor * 100)}%.`;

  if (a.decisao === 'descartar') {
    await encerrar(db, e.id, 'discarded', a as unknown as Record<string, unknown>);
    await db.query(
      `update flywheel_distiller_proposals set dismissed_at = now()
        where organization_id = $1 and id = any($2::uuid[]) and applied_at is null and dismissed_at is null`,
      [ag.organization_id, e.proposal_ids],
    );
    await avisar(db, ag.organization_id, 'info', 'Aprendizado: lição testada e descartada', `${resumo}\nFica a versão no ar.`);
    return;
  }

  const publicado = await publishAgentVersion(createAdminClient(), {
    orgId: ag.organization_id,
    agentId: ag.agent_id,
    versionId: e.challenger_version_id,
    // A campeã tem de seguir no ar: uma publicação à mão no meio recusa a promoção em vez de apagá-la.
    expectedPublishedVersionId: ag.published_version_id,
  });
  if (!publicado.ok) {
    await encerrar(db, e.id, 'discarded', { ...a, motivo: 'publicacao_vetada', publicacao: publicado.code });
    await avisar(db, ag.organization_id, 'warn', 'Aprendizado: a versão vencedora não pôde ser publicada', `${resumo}\nPublicação vetada: ${publicado.code}.`);
    return;
  }
  await encerrar(db, e.id, 'promoted', a as unknown as Record<string, unknown>);
  await db.query(
    `update flywheel_distiller_proposals
        set applied_at = now(), applied_version_id = $3, previous_version_id = $4
      where organization_id = $1 and id = any($2::uuid[]) and applied_at is null`,
    [ag.organization_id, e.proposal_ids, e.challenger_version_id, e.champion_version_id],
  );
  await avisar(db, ag.organization_id, 'info', 'Aprendizado: versão nova promovida', `${resumo}\nA versão nova está no ar. Dá para desfazer pela tela de propostas.`);
}

async function abrirExperimento(db: pg.Pool, llmCfg: LlmEdgeConfig, ag: AgenteAutomatico, log: Logger) {
  const { rows: recente } = await db.query(
    `select 1 from agent_experiments where agent_id = $1 and created_at > now() - make_interval(hours => $2) limit 1`,
    [ag.agent_id, REGRA_DO_EXPERIMENTO.horasEntreTentativas],
  );
  if (recente.length > 0) return;

  const licoes = await aprenderComVendas(db, llmCfg, ag.organization_id, log);
  if (licoes.length === 0) {
    await db.query(
      `insert into agent_experiments (organization_id, agent_id, champion_version_id, status, ended_at)
       values ($1, $2, $3, 'no_lessons', now())`,
      [ag.organization_id, ag.agent_id, ag.published_version_id],
    );
    log.info('experimento: rodada sem lição nova', { agent_id: ag.agent_id });
    return;
  }

  const { rows: dono } = await db.query<{ created_by: string | null }>(
    `select coalesce(v.created_by, a.created_by) as created_by
       from ai_agents a join ai_agent_versions v on v.id = $2 where a.id = $1`,
    [ag.agent_id, ag.published_version_id],
  );
  const criada = await criarVersaoAPartirDe(createAdminClient(), {
    orgId: ag.organization_id,
    agentId: ag.agent_id,
    baseVersionId: ag.published_version_id,
    userId: dono[0]?.created_by as string,
    // Um trecho por lição, o mesmo da aplicação manual: o "desfazer" da tela acha cada um.
    mudar: (c) => ({
      ...c,
      system_prompt: licoes.reduce((p, l) => composeAppliedPrompt(p, l.conteudo), String(c.system_prompt ?? '')),
    }),
  });
  if (!criada.ok) throw new Error(`criar versão desafiante: ${criada.message}`);

  await db.query(
    `insert into agent_experiments (organization_id, agent_id, champion_version_id, challenger_version_id, proposal_ids)
     values ($1, $2, $3, $4, $5::uuid[])`,
    [ag.organization_id, ag.agent_id, ag.published_version_id, criada.id, licoes.map((l) => l.id)],
  );
  log.info('experimento aberto', { agent_id: ag.agent_id, challenger_version: criada.versionNumber, licoes: licoes.length });
  await avisar(
    db,
    ag.organization_id,
    'info',
    'Aprendizado: versão nova em teste',
    `Metade dos contatos novos passa a ser atendida pela versão ${criada.versionNumber}, com ${licoes.length} lição(ões) tirada(s) das vendas:\n` +
      licoes.map((l) => `- ${l.conteudo}`).join('\n') +
      `\nGanha a que trouxer mais receita por contato; empate fica com a versão no ar.`,
  );
}

/** Uma rodada para todo agente com aprendizado automático. Erro de um agente não derruba os outros. */
export async function runExperimentosOnce(db: pg.Pool, llmCfg: LlmEdgeConfig, opts: { log: Logger }): Promise<void> {
  const { rows: agentes } = await db.query<AgenteAutomatico>(
    `select organization_id, id as agent_id, published_version_id
       from ai_agents
      where archived_at is null and published_version_id is not null and paused_at is null
        and (config->'aprendizado'->>'automatico') = 'true'`,
  );
  for (const ag of agentes) {
    try {
      const { rows } = await db.query<ExperimentoRodando>(
        `select id, champion_version_id, challenger_version_id, proposal_ids, started_at
           from agent_experiments where agent_id = $1 and status = 'running'`,
        [ag.agent_id],
      );
      if (rows[0]) await avaliarRodando(db, ag, rows[0], opts.log);
      else await abrirExperimento(db, llmCfg, ag, opts.log);
    } catch (err) {
      opts.log.error('experimento: rodada falhou', {
        agent_id: ag.agent_id,
        error: (err instanceof Error ? err.message : String(err)).slice(0, 200),
      });
    }
  }
}

/** O laço do worker. O estado mora no banco, então reiniciar o worker não perde nem atrasa nada. */
export async function runExperimentosLoop(
  db: pg.Pool,
  llmCfg: LlmEdgeConfig,
  opts: { intervalMs: number; log: Logger },
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    await runExperimentosOnce(db, llmCfg, opts);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, opts.intervalMs);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
    });
  }
}
