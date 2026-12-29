/**
 * A OFERTA PROATIVA — o agente oferece, sozinho, o produto que cabe em quem já conversou com ele.
 *
 * Irmã da recuperação de silêncio (`recuperacao-por-silencio.ts`) e do mesmo timer do reaper, com outro
 * alcance: a recuperação retoma uma conversa que acabou de esfriar (minutos, horas); a oferta volta a quem
 * esfriou há mais tempo, uma vez por dia no máximo, com UMA oferta escolhida pela regra da organização
 * (`followup.oferta_proativa`, ver `lib/oferta-proativa/config.ts`).
 *
 * Ela não escreve a mensagem: enfileira um `followup_turn` com o MOTIVO, e o turno de sempre decide o texto —
 * ou decide não enviar. Guardrails, horário do canal e passagem para humano valem como em qualquer retorno.
 *
 * ─── Ritmo ────────────────────────────────────────────────────────────────────────────────────────────
 * UMA oferta por agente por rodada, e só se a última oferta da organização saiu há mais de `espaco_segundos`.
 * O ritmo nasce da própria fila, sem agendamento futuro: oferta enfileirada para daqui a uma hora sai numa
 * conversa que já mudou.
 *
 * ─── O que ela NÃO toca ───────────────────────────────────────────────────────────────────────────────
 * Conversa fechada ou com dono humano, contato bloqueado ou em atendimento humano, canal fora do ar ou
 * arquivado, contato dentro de um fluxo, turno em andamento, quem falou há menos de `quieto_ha_minutos`
 * (a conversa está viva e é do atendimento), quem recebeu do agente a última
 * mensagem há menos de 6 h sem responder (insistir em cima de quem não respondeu é o passo antes do
 * bloqueio), quem recebeu QUALQUER retorno automático e não falou desde então (um por silêncio, compromisso
 * com a Meta de 07/12/2026), e quem recebeu oferta há menos de
 * `horas_entre_ofertas` (0 = sem esse relógio). Depois de um não, de "sem dinheiro" ou de uma compra nas últimas 24 h,
 * só as ofertas com `depois_da_resposta_a` (`escolherOferta`); quem disse HOJE que está sem dinheiro não recebe nenhuma.
 */
import type pg from 'pg';

import { readCurrentServiceBoundary } from '@/lib/atendimento/fronteira-server';
import { lerOfertaProativa, type OfertaProativa } from '@/lib/oferta-proativa/config';
import { ofertaDoDia } from '@/lib/oferta-proativa/calendario';
import { produtosComFluxoDeEntrega } from '@/lib/catalogo/fluxos-de-entrega';
import { comMarcaDePago, ofertaDaVez } from '@/lib/catalogo/oferta-da-vez';
import { catalogoSchema, type CatalogoConfig } from '@/lib/catalogo/tipos';
import { lerDesempenhoDasOfertas } from '@/lib/oferta-proativa/desempenho';
import { lerRitmoDoMes } from '@/lib/venda/ritmo-do-mes';
import {
  anguloDaVez,
  dentroDaFaixa,
  escolherOferta,
  motivoComPrecos,
  ID_DA_RETOMADA,
  motivoDaOferta,
  motivoDaRetomada,
  parouAntesDoPreco,
  ofertasDoCatalogo,
  produtoDaOferta,
  type MotivoDeNaoOferecer,
  type PessoaParaOferta,
} from '@/lib/oferta-proativa/decisao';
import { lerPricing, type PricingConfig } from '@/lib/preco/tipos';

import type { Logger } from '../../obs/logger';
import { canalTemPrazo } from './recuperacao-por-silencio';
import { enqueueJob } from '../../queue/queue';
import { sqlNumeroExtra } from '@/lib/ai/agents/numeros-do-agente';
import { lerMetaDoMes, type MetaDoMes } from '@/lib/venda/meta-do-mes';

/** Chave do payload do job: é por ela que o ritmo e a repetição são contados. */
export const CHAVE_DA_OFERTA = 'oferta_proativa';
/** Quantas pessoas a rodada avalia por agente, das que falaram mais recentemente. */
const LOTE = 300;
/** Falas com hora: precisam cobrir o dia inteiro, que é o que a pausa lê (máximo visto num dia, 24 a 28/12/2026: 176). */
const FALAS_DATADAS = 200;
/** Quem recebeu do agente a última mensagem há menos que isto, e não respondeu, fica de fora. */
const SEM_RESPOSTA_HORAS = 6;

interface AgenteComOferta {
  organization_id: string;
  channel_session_id: string;
  timezone: string | null;
  followup: unknown;
  config: unknown;
  provider: string | null;
  so_dentro_da_janela: boolean | null;
}

export const CONSULTA_DE_AGENTES = `
  select a.organization_id, cs.id as channel_session_id, o.timezone, pv.followup, a.config, cs.provider,
         (o.settings->'envio'->>'so_dentro_da_janela' = 'true') as so_dentro_da_janela
  from ai_agents a
  join ai_agent_versions pv on pv.id = a.published_version_id
  join organizations o on o.id = a.organization_id
  join channel_sessions cs on cs.organization_id = a.organization_id
    and (cs.id = pv.channel_session_id or ${sqlNumeroExtra('a', 'cs.id')})
  where a.archived_at is null and pv.status = 'published'
    and pv.followup->'oferta_proativa'->>'enabled' = 'true'
    and cs.status = 'WORKING' and to_jsonb(cs)->>'archived_at' is null`;

/** O ritmo da organização: quando saiu a última oferta, e quantas saíram hoje no fuso dela. */
export const CONSULTA_DO_RITMO = `
  select max(q.created_at) as ultima_em,
         count(*) filter (where q.created_at >= (date_trunc('day', now() at time zone $2) at time zone $2))::int as hoje
  from job_queue q
  where q.organization_id = $1 and q.kind = 'followup_turn' and q.payload ? '${CHAVE_DA_OFERTA}'
    and q.created_at > now() - interval '2 days'`;

export interface Candidata {
  conversation_id: string;
  contact_id: string;
  channel_session_id?: string | null;
  comprou: boolean;
  produtos: string[] | null;
  compras: { produto: string | null; em: string }[] | null;
  falas: string[] | null;
  falas_datadas: { texto: string; em: string }[] | null;
  saidas: { texto: string; em: string }[] | null;
  feitas: { id: string; em: string }[] | null;
  tags: string[] | null;
  pago_em: string | null;
  recusou_ofertas: boolean;
}

/**
 * Quem pode receber oferta deste agente agora. Toda a regra de "quem não se toca" mora aqui; a de QUAL
 * oferta, em `escolherOferta`. Parâmetros: org, canal, dias de fala, minutos de quietude, horas entre ofertas.
 */
const SELECAO_DA_CANDIDATA = `
  select v.id as conversation_id, v.contact_id, v.channel_session_id,
         exists (select 1 from revenue_ledger l where l.organization_id = v.organization_id
                  and l.contact_id = v.contact_id and l.amount_cents > 0) as comprou,
         (select array_agg(coalesce(l.metadata->>'produto', '')) from revenue_ledger l
           where l.organization_id = v.organization_id and l.contact_id = v.contact_id and l.amount_cents > 0) as produtos,
         (select jsonb_agg(jsonb_build_object('produto', coalesce(l.metadata->>'produto', ''), 'em', l.created_at))
            from revenue_ledger l
           where l.organization_id = v.organization_id and l.contact_id = v.contact_id and l.amount_cents > 0) as compras,
         (select array_agg(x.t) from (
            select coalesce(m.body, m.media_derived_text, '') as t from messages m
             where m.organization_id = v.organization_id and m.contact_id = v.contact_id and m.direction = 'inbound'
               and m.created_at > now() - interval '30 days'
             order by m.created_at desc limit 40) x) as falas,
         (select jsonb_agg(jsonb_build_object('texto', x.t, 'em', x.em)) from (
            select coalesce(m.body, m.media_derived_text, '') as t, m.created_at as em from messages m
             where m.organization_id = v.organization_id and m.contact_id = v.contact_id and m.direction = 'inbound'
               and m.created_at > now() - interval '30 days'
             order by m.created_at desc limit ${FALAS_DATADAS}) x) as falas_datadas,
         (select jsonb_agg(jsonb_build_object('texto', x.t, 'em', x.em)) from (
            select coalesce(m.body, '') as t, m.created_at as em from messages m
             where m.organization_id = v.organization_id and m.contact_id = v.contact_id and m.direction = 'outbound'
               and m.created_at > now() - interval '30 days'
             order by m.created_at desc limit 80) x) as saidas,
         (select jsonb_agg(jsonb_build_object('id', q.payload->'${CHAVE_DA_OFERTA}'->>'id', 'em', q.created_at))
            from job_queue q where q.organization_id = v.organization_id and q.contact_id = v.contact_id
             and q.payload ? '${CHAVE_DA_OFERTA}' and q.created_at > now() - interval '90 days') as feitas,
         c.tags,
         (select max(l.occurred_at) from revenue_ledger l where l.organization_id = v.organization_id
           and l.contact_id = v.contact_id and l.event_type = 'charge' and l.amount_cents > 0) as pago_em,
         (c.consent->'marketing'->>'declined_at') is not null as recusou_ofertas
  from conversations v
  join contacts c on c.id = v.contact_id and c.organization_id = v.organization_id`;

export const CONSULTA_DE_CANDIDATAS = `${SELECAO_DA_CANDIDATA}
  where v.organization_id = $1 and v.channel_session_id = $2
    and v.status in ('open', 'ai_handling', 'pending')
    and v.assigned_to_user_id is null
    and v.last_inbound_at > now() - make_interval(days => $3::int)
    and v.last_inbound_at < now() - make_interval(mins => $4::int)
    and ($6::int is null or v.last_inbound_at > now() - make_interval(hours => $6::int))
    and coalesce(c.force_human, false) = false
    and coalesce(c.is_blocked, false) = false
    and (v.last_handoff_at is null or v.last_handoff_at < now() - interval '24 hours')
    and not exists (select 1 from job_queue q where q.organization_id = v.organization_id and q.contact_id = v.contact_id
                     and q.status in ('pending', 'running'))
    and not exists (select 1 from job_queue q where q.organization_id = v.organization_id and q.contact_id = v.contact_id
                     and q.payload ? '${CHAVE_DA_OFERTA}' and q.created_at > now() - make_interval(hours => $5::int))
    -- UMA iniciativa por silêncio — compromisso dado à Meta no pedido de análise de 07/12/2026 ("no máximo um
    -- lembrete por conversa para quem não responde"). Qualquer retorno automático depois da última fala dela
    -- (lembrete, janela, oferta, retorno) conta: a próxima só depois que ela voltar a falar. Antes só a oferta
    -- anterior contava, e o relógio de 6 h abaixo soltava a oferta em cima do lembrete — medido 17–20/12: 232 de
    -- 572 ofertas foram a 2ª mensagem a quem não tinha respondido, com 5416 e 7336 em qualidade vermelha.
    and not exists (select 1 from job_queue q where q.organization_id = v.organization_id and q.contact_id = v.contact_id
                     and q.kind = 'followup_turn' and q.created_at > v.last_inbound_at)
    and not exists (select 1 from followup_enrollments e where e.organization_id = v.organization_id
                     and e.contact_id = v.contact_id and e.status in ('active', 'waiting_reply', 'paused_handoff'))
    -- Combinado é silêncio (decisão do dono, 28/11/2026): com retorno marcado, nenhuma oferta até a data. Medido: um
    -- cliente fechou R$ 60 para sexta e recebeu três ofertas antes dela, a última de um produto fora do assunto dele.
    and not exists (select 1 from cron_jobs j where j.organization_id = v.organization_id and j.contact_id = v.contact_id
                     and j.kind = 'at' and j.job_kind = 'followup_turn' and j.enabled = true and j.cancelled_at is null
                     and j.next_run_at > now())
    and not exists (select 1 from messages m where m.organization_id = v.organization_id and m.conversation_id = v.id
                     and m.direction = 'outbound' and m.created_at > greatest(v.last_inbound_at, now() - interval '${SEM_RESPOSTA_HORAS} hours'))
  order by v.last_inbound_at desc
  limit ${LOTE}`;

export interface ResultadoDaOferta {
  ofertas: number;
}

/** A pessoa, como a regra pura a lê. */
export function pessoaDaCandidata(c: Candidata): PessoaParaOferta {
  return {
    comprou: c.comprou,
    produtosComprados: (c.produtos ?? []).filter((p) => p !== ''),
    compras: (c.compras ?? []).map((x) => ({ produto: x.produto ?? '', em: new Date(x.em) })),
    falas: (c.falas ?? []).filter((f) => f.trim() !== ''),
    falasDatadas: (c.falas_datadas ?? [])
      .filter((f) => f.texto.trim() !== '')
      .map((f) => ({ texto: f.texto, em: new Date(f.em) })),
    saidas: (c.saidas ?? []).map((s) => ({ texto: s.texto, em: new Date(s.em) })),
    ofertasFeitas: (c.feitas ?? []).filter((f) => typeof f.id === 'string').map((f) => ({ id: f.id, em: new Date(f.em) })),
  };
}

/**
 * Até quantas horas depois da última mensagem da pessoa a oferta ainda pode sair, ou `null` sem prazo. Com prazo de 24 h
 * (canal oficial, ou a organização exige a janela em todo envio automático), só entra quem falou nas últimas 23 h — a
 * hora que sobra é do turno e da fila. Medido em 26/11/2026: a oferta escolhia quem falou até 7 dias antes e o turno
 * barrava pela janela: das 50 ofertas do dia, 45 caíram fora da janela e nenhuma virou mensagem, e o teto do dia se
 * esgotou ao meio-dia sem uma venda possível.
 */
export function horasDaJanela(provider: string | null, soDentroDaJanela: boolean | null): number | null {
  return canalTemPrazo(provider, soDentroDaJanela === true) ? 23 : null;
}

/** O catálogo do agente, como o turno o lê. Ausente, desligado ou inválido = `null`. */
export function lerCatalogo(config: unknown): CatalogoConfig | null {
  const bruto = config !== null && typeof config === 'object' ? (config as Record<string, unknown>).catalog : undefined;
  const r = catalogoSchema.safeParse(bruto);
  return r.success && r.data.enabled ? r.data : null;
}

/**
 * As ofertas automáticas desta pessoa: o produto que a oferta da vez do catálogo libera (a MESMA regra do turno, para
 * a agente saber cobrar o que ofereceu) e as cobranças avulsas do tema dela. Quem pediu para parar o acompanhamento
 * não recebe nenhuma automática.
 */
export function automaticasDaCandidata(
  c: Candidata,
  pricing: Pick<PricingConfig, 'extras'> | null,
  catalogo: CatalogoConfig | null,
  produtosComFluxo: readonly string[],
  cfg: Pick<OfertaProativa, 'ofertas'>,
  agora: Date,
  meta?: MetaDoMes | null,
) {
  if (c.recusou_ofertas) return [];
  const vez =
    catalogo === null
      ? null
      : ofertaDaVez(
          catalogo,
          { tags: comMarcaDePago(c.tags ?? []), pagoEm: c.pago_em ? new Date(c.pago_em) : null },
          (c.saidas ?? []).map((s) => ({ direction: 'outbound', body: s.texto, sent_at: s.em })),
          produtosComFluxo,
          agora,
          meta,
        );
  const produto = vez !== null && !vez.jaOferecida ? vez.produto : null;
  return ofertasDoCatalogo(
    { extras: pricing?.extras ?? [], produto },
    (c.falas ?? []).filter((f) => f.trim() !== ''),
    cfg,
    meta,
  );
}

/** Pode sair uma oferta deste agente nesta rodada? Ritmo e teto do dia. */
export function ritmoPermite(
  cfg: Pick<OfertaProativa, 'espaco_segundos' | 'maximo_por_dia'>,
  ritmo: { ultima_em: string | null; hoje: number },
  agora: Date,
): boolean {
  if (ritmo.hoje >= cfg.maximo_por_dia) return false;
  if (ritmo.ultima_em === null) return true;
  return agora.getTime() - new Date(ritmo.ultima_em).getTime() >= cfg.espaco_segundos * 1000;
}

export async function oferecerAQuemCabe(
  pool: pg.Pool,
  log: Logger,
  opcoes: { agora?: Date } = {},
): Promise<ResultadoDaOferta> {
  const agora = opcoes.agora ?? new Date();
  const resultado: ResultadoDaOferta = { ofertas: 0 };
  const { rows: agentes } = await pool.query<AgenteComOferta>(CONSULTA_DE_AGENTES);

  for (const ag of agentes) {
    const lida = lerOfertaProativa(ag.followup);
    if (lida === null || !dentroDaFaixa(lida, agora, ag.timezone)) continue;
    // O DIA DA OFERTA (`lib/oferta-proativa/calendario.ts`): dia de segurar não oferece; dia forte traz o catálogo mais cedo.
    const cfg = ofertaDoDia(lida, agora, ag.timezone);
    if (cfg === null) continue;
    const pricing = lerPricing(ag.config);
    const catalogo = lerCatalogo(ag.config);
    // Falha ao ler os fluxos = nenhum produto de material completo: na dúvida, o catálogo não oferece.
    const produtosComFluxo = catalogo === null ? [] : await produtosComFluxoDeEntrega(pool, ag.organization_id).catch(() => []);
    const ritmo = await pool.query<{ ultima_em: string | null; hoje: number }>(CONSULTA_DO_RITMO, [
      ag.organization_id,
      ag.timezone ?? 'UTC',
    ]);
    if (!ritmoPermite(cfg, ritmo.rows[0] ?? { ultima_em: null, hoje: 0 }, agora)) continue;
    const meta = await lerMetaDoMes(pool, ag.organization_id, pricing, agora, ag.timezone ?? undefined);
    // A alavanca do ritmo: mês atrasado na meta de receita = entre as ofertas novas para a pessoa, a que mais rende.
    const [desempenho, ritmoDoMes] = await Promise.all([
      lerDesempenhoDasOfertas(pool, ag.organization_id, agora),
      lerRitmoDoMes(pool, ag.organization_id, ag.timezone ?? 'America/Sao_Paulo', agora),
    ]);
    const alavanca = { receita: ritmoDoMes === 'atrasada', desempenho };

    const { rows } = await pool.query<Candidata>(CONSULTA_DE_CANDIDATAS, [
      ag.organization_id,
      ag.channel_session_id,
      cfg.falou_nos_ultimos_dias,
      cfg.quieto_ha_minutos,
      cfg.horas_entre_ofertas,
      horasDaJanela(ag.provider, ag.so_dentro_da_janela),
    ]);

    for (const c of rows) {
      const automaticas = automaticasDaCandidata(c, pricing, catalogo, produtosComFluxo, cfg, agora, meta);
      const pessoa = pessoaDaCandidata(c);
      const escolha = escolherOferta(pessoa, cfg, agora, automaticas, meta, alavanca, ag.timezone);
      if (escolha.oferta === null) continue;
      const idDaOferta = escolha.oferta.id;
      const jaOuviu = pessoa.ofertasFeitas.some((f) => f.id === idDaOferta);
      const anguloBruto = anguloDaVez(escolha.oferta, pessoa);
      // Caminho com preço que não bate com o cadastro sai sem o caminho, não sem a oferta.
      const angulo = anguloBruto === null ? null : motivoComPrecos(anguloBruto, pricing);
      const motivo = motivoComPrecos(escolha.oferta.motivo, pricing);
      if (motivo === null) {
        // O nome da marca não bate com nenhum preço cadastrado: a oferta não sai até alguém corrigir.
        log.warn('oferta proativa — preço da marca não cadastrado', { oferta: escolha.oferta.id });
        continue;
      }
      const fronteira = await readCurrentServiceBoundary(pool, ag.organization_id, c.conversation_id);
      if (fronteira === null) continue;
      // Parou no meio, antes de ouvir valor: a retomada volta ao ponto dela, e a oferta fica para depois da resposta.
      const ondeParou = parouAntesDoPreco(pessoa);
      const idDoRegistro = ondeParou === null ? escolha.oferta.id : ID_DA_RETOMADA;
      await enqueueJob(pool, ag.organization_id, {
        leadId: c.contact_id,
        kind: 'followup_turn',
        // Oferta que falha não insiste: amanhã a regra decide de novo.
        maxAttempts: 2,
        payload: {
          reason:
            ondeParou === null
              ? motivoDaOferta(escolha.oferta, motivo, angulo, jaOuviu, escolha.passoMenor)
              : motivoDaRetomada(ondeParou),
          conversation_id: c.conversation_id,
          service_boundary: {
            organization_id: fronteira.organization_id,
            contact_id: fronteira.contact_id,
            conversation_id: fronteira.conversation_id,
            service_revision: fronteira.service_revision,
            demanda_id: fronteira.demanda_id,
            demanda_revision: fronteira.demanda_revision,
          },
          // `alavanca` fica no registro para medir depois se a ordem pelo valor rendeu mais que a da meta.
          [CHAVE_DA_OFERTA]: { id: idDoRegistro, alavanca: alavanca.receita ? 'receita' : 'variedade' },
        },
      });
      resultado.ofertas += 1;
      // Só ids: o texto da conversa não vai para o log.
      log.info('oferta proativa — agente acordado', {
        conversation_id: c.conversation_id,
        oferta: idDoRegistro,
        alavanca: alavanca.receita ? 'receita' : 'variedade',
        com_angulo: angulo !== null,
      });
      break; // uma por agente por rodada: o ritmo é o espaço entre rodadas
    }
  }
  return resultado;
}

/** A conversa mais recente deste contato, com tudo que a regra lê — sem os filtros de "pode receber agora". */
export const CONSULTA_DA_CANDIDATA_DO_CONTATO = `${SELECAO_DA_CANDIDATA}
  where v.organization_id = $1 and v.contact_id = $2
  order by v.last_inbound_at desc nulls last
  limit 1`;

/** O agente com oferta proativa da organização: o do canal da conversa primeiro. */
export const CONSULTA_DO_AGENTE_DO_CONTATO = `${CONSULTA_DE_AGENTES}
    and a.organization_id = $1
  order by (cs.id = $2) desc
  limit 1`;

export type SugestaoDeOferta =
  | { produto: string; preco_cents: number | null; passo_menor: boolean; ja_ouviu: boolean }
  | { produto: null; porque: MotivoDeNaoOferecer | 'sem_oferta_proativa' | 'sem_conversa' };

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/**
 * O que a oferta proativa ofereceria a ESTA pessoa agora — a mesma regra do worker (`oferecerAQuemCabe`), para o
 * painel da conversa mostrar ao atendente a próxima oferta. Não enfileira nada e ignora o ritmo da organização e a
 * janela de horário: isso decide QUANDO a oferta sai, não QUAL é.
 */
export async function sugestaoDeOfertaParaContato(
  pool: pg.Pool,
  organizationId: string,
  contactId: string,
  agora: Date = new Date(),
): Promise<SugestaoDeOferta> {
  const { rows: candidatas } = await pool.query<Candidata>(CONSULTA_DA_CANDIDATA_DO_CONTATO, [organizationId, contactId]);
  const c = candidatas[0];
  if (!c) return { produto: null, porque: 'sem_conversa' };
  const { rows: agentes } = await pool.query<AgenteComOferta>(CONSULTA_DO_AGENTE_DO_CONTATO, [organizationId, c.channel_session_id ?? null]);
  const ag = agentes[0];
  const cfg = ag ? lerOfertaProativa(ag.followup) : null;
  if (!ag || cfg === null) return { produto: null, porque: 'sem_oferta_proativa' };
  const pricing = lerPricing(ag.config);
  const catalogo = lerCatalogo(ag.config);
  const produtosComFluxo = catalogo === null ? [] : await produtosComFluxoDeEntrega(pool, organizationId).catch(() => []);
  const [meta, desempenho, ritmoDoMes] = await Promise.all([
    lerMetaDoMes(pool, organizationId, pricing, agora, ag.timezone ?? undefined),
    lerDesempenhoDasOfertas(pool, organizationId, agora),
    lerRitmoDoMes(pool, organizationId, ag.timezone ?? 'America/Sao_Paulo', agora),
  ]);
  const automaticas = automaticasDaCandidata(c, pricing, catalogo, produtosComFluxo, cfg, agora, meta);
  const pessoa = pessoaDaCandidata(c);
  const escolha = escolherOferta(pessoa, cfg, agora, automaticas, meta, { receita: ritmoDoMes === 'atrasada', desempenho }, ag.timezone);
  if (escolha.oferta === null) return { produto: null, porque: escolha.porque };
  const produto = produtoDaOferta(escolha.oferta);
  const preco = pricing?.extras?.find((e) => normalizar(e.name) === normalizar(produto))?.price_cents ?? null;
  return {
    produto,
    preco_cents: preco,
    passo_menor: escolha.passoMenor,
    ja_ouviu: pessoa.ofertasFeitas.some((f) => f.id === escolha.oferta.id),
  };
}
