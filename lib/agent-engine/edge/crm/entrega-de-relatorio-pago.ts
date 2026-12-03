/**
 * A ENTREGA DO RELATÓRIO PAGO — a rede embaixo da entrega.
 *
 * O relatório sob medida (ex.: o Código da Conexão) só sai quando a agente escreve a marca `[[RELATORIO: …]]`. Se ela
 * não escreve, ninguém percebe: medido em 03/12/2026, a Marlene pagou às 9h54, a agente disse "já está sendo montado"
 * e o PDF só saiu às 18h58, depois de ela perguntar "cadê?". Esta rotina olha o SINTOMA, não a causa: pagamento de
 * relatório com mais de `ESPERA_MS` e nenhum PDF dele na conversa desde então. Acorda a agente UMA vez por pagamento
 * para entregar; se o PDF ainda não sair, abre um aviso na Central para uma pessoa entregar.
 *
 * Não toca: pagamento com mais de 23 h (fora da janela do canal), conversa com pessoa no comando, contato bloqueado
 * ou em atendimento humano, e contato com trabalho na fila (o turno em curso já recebe o bloco que manda entregar).
 */
import type pg from 'pg';

import { readCurrentServiceBoundary } from '@/lib/atendimento/fronteira-server';
import { extrasDaConfig, slugDoExtra } from '@/lib/preco/extras';
import { legendaDoRelatorio } from '@/lib/preco/relatorio-pronto';
import { lerPricing } from '@/lib/preco/tipos';

import { insertInboxItem } from '../../db/repository';
import type { Logger } from '../../obs/logger';
import { enqueueJob } from '../../queue/queue';

/** Quanto tempo depois do pagamento, sem o PDF, a rede age. */
export const ESPERA_MS = 15 * 60_000;
/** Chave do payload que liga o turno ao pagamento — é por ela que "uma vez por pagamento" é conferido. */
export const CHAVE_DA_ENTREGA = 'entrega_do_relatorio';
// shortcut: o lote conta todo extra pago em 23 h (relatório ou não); com mais de 25 por rodada, filtrar o relatório no SQL.
const LOTE = 25;

interface Candidata {
  pagamento_id: string;
  organization_id: string;
  contact_id: string;
  conversation_id: string;
  extra: string;
  quantidade: number;
  pago_em: string;
  minutos: number;
  acordada: boolean;
  config: unknown;
  legendas: string[] | null;
}

/** `$1` = espera em ms. Exportada para o teste de invariante conferir as colunas no schema real. */
export const CONSULTA_DE_CANDIDATAS = `
  select r.id as pagamento_id, r.organization_id, r.contact_id, v.id as conversation_id,
         r.metadata->>'extra' as extra, r.occurred_at::text as pago_em,
         case when r.metadata->>'quantidade' ~ '^[0-9]{1,2}$' then (r.metadata->>'quantidade')::int else 1 end as quantidade,
         floor(extract(epoch from (now() - r.occurred_at)) / 60)::int as minutos,
         exists (select 1 from job_queue j where j.organization_id = r.organization_id and j.contact_id = r.contact_id
                  and j.payload->>'${CHAVE_DA_ENTREGA}' = r.id::text) as acordada,
         (select a.config from ai_agents a where a.organization_id = r.organization_id and a.published_version_id is not null
           and a.config->'pricing' is not null order by a.priority nulls last limit 1) as config,
         (select array_agg(m.body) from messages m where m.organization_id = r.organization_id and m.conversation_id = v.id
           and m.direction = 'outbound' and m.created_at >= r.occurred_at - interval '1 minute' and m.body like '📜%') as legendas
  from revenue_ledger r
  join contacts c on c.id = r.contact_id and c.organization_id = r.organization_id
  join lateral (select v.* from conversations v where v.organization_id = r.organization_id and v.contact_id = r.contact_id
                order by v.last_message_at desc nulls last limit 1) v on true
  where r.event_type = 'charge' and r.metadata ? 'extra'
    and r.occurred_at > now() - interval '23 hours'
    and r.occurred_at < now() - ($1 * interval '1 millisecond')
    and v.status in ('open', 'ai_handling') and v.assigned_to_user_id is null
    and coalesce(c.force_human, false) = false and coalesce(c.is_blocked, false) = false
    and not exists (select 1 from job_queue j where j.organization_id = r.organization_id and j.contact_id = r.contact_id
                     and j.status in ('pending', 'running'))
  order by r.occurred_at
  limit ${LOTE}`;

/** O que fazer com um pagamento. Pura: `null` = não é relatório ou o PDF já saiu. */
export function decidirEntrega(c: Pick<Candidata, 'extra' | 'acordada' | 'config' | 'legendas'> & { quantidade?: number }): { acao: 'acordar' | 'avisar'; nome: string } | null {
  const extra = extrasDaConfig(lerPricing(c.config)).find((e) => slugDoExtra(e.name) === c.extra);
  if (!extra?.report) return null;
  const legenda = legendaDoRelatorio(extra);
  // Um PDF por unidade paga.
  if ((c.legendas ?? []).filter((b) => b.trim().startsWith(legenda)).length >= (c.quantidade ?? 1)) return null;
  return { acao: c.acordada ? 'avisar' : 'acordar', nome: extra.name };
}

export function motivoDaEntrega(nome: string, minutos: number): string {
  return (
    `entrega pendente: ela pagou *${nome}* há ${minutos} min e o PDF ainda não saiu. Esta resposta É A ENTREGA, numa ÚNICA ` +
    'chamada de envio: meia frase dizendo que está pronto e, no mesmo envio, a marca do relatório com os dados que ela já ' +
    'mandou na conversa. Se falta um dado, peça só ele. Não cobre nada e não ofereça outra coisa nesta mensagem.'
  );
}

export async function entregarRelatoriosPagos(
  pool: Pick<pg.Pool, 'query'>,
  log: Logger,
  opcoes: { esperaMs?: number } = {},
): Promise<{ acordadas: number; avisadas: number }> {
  const { rows } = await pool.query<Candidata>(CONSULTA_DE_CANDIDATAS, [opcoes.esperaMs ?? ESPERA_MS]);
  const resultado = { acordadas: 0, avisadas: 0 };
  for (const c of rows) {
    const decisao = decidirEntrega(c);
    if (decisao === null) continue;
    if (decisao.acao === 'acordar') {
      const fronteira = await readCurrentServiceBoundary(pool, c.organization_id, c.conversation_id);
      if (fronteira === null) continue;
      await enqueueJob(pool, c.organization_id, {
        leadId: c.contact_id,
        kind: 'followup_turn',
        maxAttempts: 2,
        payload: {
          reason: motivoDaEntrega(decisao.nome, c.minutos),
          conversation_id: c.conversation_id,
          service_boundary: {
            organization_id: fronteira.organization_id,
            contact_id: fronteira.contact_id,
            conversation_id: fronteira.conversation_id,
            service_revision: fronteira.service_revision,
            demanda_id: fronteira.demanda_id,
            demanda_revision: fronteira.demanda_revision,
          },
          [CHAVE_DA_ENTREGA]: c.pagamento_id,
        },
      });
      resultado.acordadas += 1;
      log.warn('relatório pago sem entrega — agente acordada para entregar', { conversation_id: c.conversation_id, minutos: c.minutos });
      continue;
    }
    const aviso = await insertInboxItem(
      pool,
      c.organization_id,
      {
        kind: 'handoff',
        severity: 'critical',
        title: `Relatório pago sem entrega — ${decisao.nome}`,
        body:
          `A cliente pagou ${decisao.nome} há ${c.minutos} minutos e o PDF não saiu, nem depois de o sistema pedir a ` +
          'entrega de novo. Abra a conversa e entregue, ou confira em Agente de IA › Execuções o que impediu.',
        refKind: 'conversation',
        refId: c.conversation_id,
      },
      'kind_ref_e_titulo',
    );
    if (aviso !== null) {
      resultado.avisadas += 1;
      log.error('relatório pago sem entrega depois do pedido — aviso aberto na Central', { conversation_id: c.conversation_id, minutos: c.minutos });
    }
  }
  return resultado;
}
