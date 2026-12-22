/**
 * A leitura da JORNADA NO APP (`./jornada.ts`): os fatos de cada cliente, em dias no fuso da organização.
 *
 * Lê com o pool do servidor (sem RLS): toda consulta é presa à organização que a rota resolveu da sessão, nunca do
 * pedido. O universo é quem teve alguma linha em `area_eventos` nos últimos 60 dias (o convite inclusive); as listas
 * de dias cobrem 120 dias, o bastante para as 8 semanas de coortes mais os 14 dias do passo mais longo.
 */
import type pg from "pg";

import { diaNoFuso } from "./dados";
import { estadoNoApp, type EstadoNoApp, type FatosDaCliente } from "./jornada";

/** O que a casa grava sozinha (o convite, o aviso de pagamento) não é a cliente usando o app. */
const SO_ACAO_DELA = `tipo <> 'convite_criado' and tipo <> 'presente_usado' and tipo !~ '(_pago|_paga|_pagos|_ativado)$'`;

const FATOS = `
  with ev as (
    select contact_id, tipo, created_at, (created_at at time zone $2)::date as dia
      from area_eventos
     where organization_id = $1 and created_at > now() - interval '120 days'
       and ($3::uuid is null or contact_id = $3::uuid)
  ),
  universo as (select distinct contact_id from ev where created_at > now() - interval '60 days')
  select u.contact_id,
         coalesce(nullif(c.display_name, ''), c.name) as nome,
         (select max(created_at) from ev where ev.contact_id = u.contact_id and tipo = 'convite_criado') as convite_em,
         (select min((a.created_at at time zone $2)::date)::text from area_eventos a
           where a.organization_id = $1 and a.contact_id = u.contact_id and a.tipo in ('entrou', 'visitou')) as primeira_entrada,
         coalesce((select array_agg(distinct dia::text) from ev where ev.contact_id = u.contact_id and ${SO_ACAO_DELA}), '{}') as dias_ativos,
         coalesce((select array_agg(distinct dia::text) from ev where ev.contact_id = u.contact_id and tipo = 'carta_do_dia'), '{}') as dias_com_carta,
         coalesce((select array_agg(distinct dia::text) from ev where ev.contact_id = u.contact_id and tipo = 'diario_escrito'), '{}') as dias_com_diario,
         exists (select 1 from area_avisos v where v.organization_id = $1 and v.contact_id = u.contact_id) as aviso_ligado,
         coalesce((select array_agg(distinct (r.occurred_at at time zone $2)::date::text) from revenue_ledger r
                    where r.organization_id = $1 and r.contact_id = u.contact_id and r.event_type = 'charge'
                      and r.occurred_at > now() - interval '120 days'), '{}') as dias_com_compra,
         exists (select 1 from revenue_ledger r
                  where r.organization_id = $1 and r.contact_id = u.contact_id and r.event_type = 'charge') as comprou_alguma_vez
    from universo u
    join contacts c on c.id = u.contact_id and c.organization_id = $1
   where not coalesce(c.is_anonymized, false)`;

export async function fusoDaOrg(pool: pg.Pool, orgId: string): Promise<string> {
  const { rows } = await pool.query<{ timezone: string | null }>("select timezone from organizations where id = $1", [orgId]);
  return rows[0]?.timezone || "America/Sao_Paulo";
}

export async function lerFatosDaJornada(
  pool: pg.Pool,
  orgId: string,
  fuso: string,
  contactId: string | null = null,
): Promise<FatosDaCliente[]> {
  const { rows } = await pool.query<Omit<FatosDaCliente, "convite_em"> & { convite_em: Date | null }>(FATOS, [orgId, fuso, contactId]);
  return rows.map((r) => ({ ...r, convite_em: r.convite_em ? new Date(r.convite_em).toISOString() : null }));
}

/** O estado de UMA cliente para o painel da conversa; `null` = não passou pelo app nos últimos 60 dias. */
export async function estadoDoContatoNoApp(pool: pg.Pool, orgId: string, contactId: string): Promise<EstadoNoApp | null> {
  const fuso = await fusoDaOrg(pool, orgId);
  const [f] = await lerFatosDaJornada(pool, orgId, fuso, contactId);
  return f ? estadoNoApp(f, diaNoFuso(new Date().toISOString(), fuso)) : null;
}
