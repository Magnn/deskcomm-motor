/**
 * A medição da saúde da operação de UMA organização: três leituras de banco, sem rede.
 *
 * Toda consulta filtra `organization_id` pelo parâmetro, que vem da lista de organizações do próprio banco
 * (`organizacoesEmOperacao`), nunca de entrada externa. Medido em produção em 19/12/2026: ~1,5 s no total.
 */
import type pg from "pg";

import { MARCA_DO_SILENCIO_ATE_O_PAGAMENTO } from "@/lib/agent-engine/agent/conversa-gratuita";
import { bancoBarrouAChave, naoDeuComAChave } from "@/lib/pagamentos/chave-barrada";

import type { Medicao, NumeroMedido } from "./sinais";

type Db = Pick<pg.Pool, "query">;

/** Organizações com agente publicado que receberam mensagem nos últimos 7 dias: só elas têm operação a vigiar. */
export async function organizacoesEmOperacao(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `select o.id
       from organizations o
      where exists (select 1 from ai_agents a
                     where a.organization_id = o.id and a.is_active and a.archived_at is null and a.published_version_id is not null)
        and exists (select 1 from conversations c
                     where c.organization_id = o.id and c.last_inbound_at > now() - interval '7 days')`,
  );
  return rows.map((r) => r.id);
}

/**
 * A cliente escreveu há mais de 10 min (e menos de 3 h) e ninguém respondeu. A última mensagem da conversa tem de ser
 * fala de verdade dela: reação e figurinha não pedem resposta (a agente cala diante delas de propósito), e o silêncio
 * até o pagamento é marcado na própria mensagem. Mesmas exclusões do resgate (`resgate-de-lead-sem-resposta.ts`).
 */
const SEM_RESPOSTA = `
  with ultima as (
    select distinct on (m.conversation_id) m.conversation_id, m.direction, m.type, m.created_at, m.metadata
      from messages m
     where m.organization_id = $1 and m.created_at > now() - interval '180 minutes'
     order by m.conversation_id, m.created_at desc
  )
  select count(*)::int as n
    from ultima u
    join conversations c on c.id = u.conversation_id and c.organization_id = $1
   where u.direction = 'inbound'
     and u.type not in ('reaction', 'sticker')
     and coalesce((u.metadata->>'${MARCA_DO_SILENCIO_ATE_O_PAGAMENTO}')::boolean, false) = false
     and u.created_at < now() - interval '10 minutes'
     and not c.is_group and c.status in ('open', 'ai_handling') and c.assigned_to_user_id is null
     and (c.bot_silenced_until is null or c.bot_silenced_until < now())`;

const NUMEROS = `
  select coalesce(right(regexp_replace(s.phone_number, '\\D', '', 'g'), 4), left(s.id::text, 4)) as final,
         s.status,
         (select count(*) from messages m
           where m.organization_id = s.organization_id and m.channel_session_id = s.id and m.direction = 'inbound'
             and m.sent_at > now() - interval '1 hour')::int as entrada_ultima_hora,
         (select count(*) from messages m, generate_series(1, 7) k
           where m.organization_id = s.organization_id and m.channel_session_id = s.id and m.direction = 'inbound'
             and m.sent_at > now() - k * interval '1 day' - interval '1 hour'
             and m.sent_at <= now() - k * interval '1 day')::float / 7 as media_da_hora,
         exists (select 1 from messages m
                  where m.organization_id = s.organization_id and m.channel_session_id = s.id and m.direction = 'inbound'
                    and m.sent_at > now() - interval '7 days') as em_uso
    from channel_sessions s
   where s.organization_id = $1 and s.archived_at is null`;

/**
 * Falas das últimas 24 h que PODEM ser chave recusada, só de quem recebeu chave ou Pix antes delas (7 dias). O SQL só
 * recorta; quem decide é a mesma régua da troca para a chave reserva (`lib/pagamentos/chave-barrada.ts`).
 */
const FALAS_SOBRE_A_CHAVE = `
  select m.contact_id, m.body
    from messages m
   where m.organization_id = $1 and m.direction = 'inbound' and m.sent_at > now() - interval '24 hours'
     and m.body ~* '(golpe|fraude|denunc|chave|pix|banco)'
     and exists (select 1 from messages o
                  where o.organization_id = m.organization_id and o.contact_id = m.contact_id and o.direction = 'outbound'
                    and o.sent_at < m.sent_at and o.sent_at > m.sent_at - interval '7 days'
                    and o.body ~* '(chave|pix)')`;

export async function medirSaude(db: Db, organizationId: string): Promise<Medicao> {
  const [semResposta, numeros, falas] = await Promise.all([
    db.query<{ n: number }>(SEM_RESPOSTA, [organizationId]),
    db.query<{ final: string; status: string; entrada_ultima_hora: number; media_da_hora: number; em_uso: boolean }>(NUMEROS, [
      organizationId,
    ]),
    db.query<{ contact_id: string; body: string | null }>(FALAS_SOBRE_A_CHAVE, [organizationId]),
  ]);

  const recusaram = new Set(
    falas.rows.filter((f) => f.body && (bancoBarrouAChave(f.body) || naoDeuComAChave(f.body))).map((f) => f.contact_id),
  );

  return {
    conversasSemResposta: semResposta.rows[0]?.n ?? 0,
    numeros: numeros.rows.map(
      (r): NumeroMedido => ({
        final: r.final,
        status: r.status,
        entradaUltimaHora: r.entrada_ultima_hora,
        mediaDaHora: Number(r.media_da_hora),
        emUso: r.em_uso,
      }),
    ),
    clientesComChaveRecusada: recusaram.size,
  };
}
