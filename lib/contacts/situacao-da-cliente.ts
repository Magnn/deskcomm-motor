/**
 * A SITUAÇÃO DA CLIENTE AGORA, para o resumo no painel da conversa: o que falta pagar e para quando foi
 * combinado, se ela usa o app (área do cliente) e quanto a IA já gastou com ela.
 *
 * Cada leitura falha sozinha (vira `null` na resposta): um pedaço que não carrega não apaga o resumo.
 */
import type pg from "pg";

import { sqlNumeroExtra } from "@/lib/ai/agents/numeros-do-agente";
import type { EstadoNoApp } from "@/lib/area-do-cliente/jornada";
import { estadoDoContatoNoApp } from "@/lib/area-do-cliente/jornada-servidor";
import { buscaDataDoRestante, buscaRestanteCombinado } from "@/lib/followup/retorno-pg";
import { lerPricing } from "@/lib/preco/tipos";

export interface RestanteDaCliente {
  valor_cents: number;
  /** A data prometida para pagar; `null` quando o restante sai do livro sem dia marcado. */
  combinado_para: string | null;
}

/** O agente publicado no número da conversa mais recente da pessoa: é dele a tabela de preço. */
const CONFIG_DO_AGENTE_DO_CONTATO = `
  select a.config
    from conversations c
    join ai_agents a on a.organization_id = c.organization_id and a.archived_at is null
    join ai_agent_versions pv on pv.id = a.published_version_id and pv.status = 'published'
   where c.organization_id = $1 and c.contact_id = $2
     and (pv.channel_session_id = c.channel_session_id or ${sqlNumeroExtra("a", "c.channel_session_id")})
   order by c.updated_at desc nulls last
   limit 1`;

export async function restanteDaCliente(pool: pg.Pool, orgId: string, contactId: string): Promise<RestanteDaCliente | null> {
  const { rows } = await pool.query<{ config: unknown }>(CONFIG_DO_AGENTE_DO_CONTATO, [orgId, contactId]);
  const pricing = lerPricing(rows[0]?.config);
  if (!pricing?.enabled) return null;
  const valor = await buscaRestanteCombinado(pool, orgId, contactId, pricing.list_price_cents, pricing.steps.map((d) => d.price_cents));
  if (valor === null) return null;
  return { valor_cents: valor, combinado_para: await buscaDataDoRestante(pool, orgId, contactId) };
}

export interface UsoDoApp {
  /** Última vez que ela abriu a área do cliente; `null` = nunca entrou. */
  ultimo_acesso: string | null;
  /** Onde ela está na jornada do app hoje (`lib/area-do-cliente/jornada.ts`); `null` = fora do app nos últimos 60 dias. */
  estado: EstadoNoApp | null;
}

export async function usoDoApp(pool: pg.Pool, orgId: string, contactId: string): Promise<UsoDoApp> {
  const { rows } = await pool.query<{ ultimo: Date | null }>(
    `select max(coalesce(last_seen_at, created_at)) as ultimo
       from area_sessoes where organization_id = $1 and contact_id = $2`,
    [orgId, contactId],
  );
  const u = rows[0]?.ultimo ?? null;
  return {
    ultimo_acesso: u ? new Date(u).toISOString() : null,
    // O estado falhar não apaga o último acesso: vira `null` e a linha segue com a data.
    estado: await estadoDoContatoNoApp(pool, orgId, contactId).catch(() => null),
  };
}

export interface CustoDeIa {
  /** Centavo de DÓLAR, a moeda em que o fornecedor cobra (`llm_calls.cost_cents`). Não convertemos. */
  usd_cents: number;
  chamadas: number;
  /** Chamadas sem preço conhecido: o custo acima é MENOR que o real. */
  sem_preco: number;
}

export async function custoDeIa(pool: pg.Pool, orgId: string, contactId: string): Promise<CustoDeIa> {
  const { rows } = await pool.query<{ custo: string | null; chamadas: string; sem_preco: string }>(
    `select sum(cost_cents) as custo, count(*) as chamadas, count(*) filter (where cost_cents is null) as sem_preco
       from llm_calls where organization_id = $1 and contact_id = $2`,
    [orgId, contactId],
  );
  const r = rows[0];
  return { usd_cents: Number(r?.custo ?? 0), chamadas: Number(r?.chamadas ?? 0), sem_preco: Number(r?.sem_preco ?? 0) };
}
