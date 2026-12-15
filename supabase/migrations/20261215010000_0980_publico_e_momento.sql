-- 0980 — PÚBLICO E MOMENTO: quem compra e quando, pelo que aconteceu de verdade.
--
-- A plataforma de anúncio quebra o gasto por idade e por hora; quem sabe quem PAGOU é este banco.
-- Medido em 14/12/2026 na operação que pediu esta tela: 79% das compradoras com data de nascimento
-- tinham 45 anos ou mais, enquanto a plataforma levava 28% do gasto para 25–44; e a receita por lead
-- dobrava na virada do mês (dia de pagamento do público) em relação ao meio do mês. As duas respostas
-- saíram de consultas à mão — esta função as devolve prontas para a tela Meta Ads.
--
-- A COORTE é de quem ENTROU no período por um anúncio (`source_metadata.ad_id`), como em
-- `fn_resultado_por_anuncio`: pagou = pagou em até 48 h; receita = o que pagou em até 7 dias, sem as
-- cobranças estornadas. A hora, o dia da semana e o dia do mês são os do fuso da organização.
-- A idade é de quem PAGOU no período e tem `birthdate`, com a cobertura ao lado: a tela diz de quantas
-- compradoras a idade é conhecida, em vez de deixar a parte parecer o todo.
--
-- Só função nova (SECURITY INVOKER, como a vizinha): quem isola a organização são as políticas das
-- tabelas, e a rota que usa a service role filtra `p_org` pela sessão.

create or replace function public.fn_publico_e_momento(
  p_org uuid,
  p_de timestamptz,
  p_ate timestamptz,
  p_fuso text default 'America/Sao_Paulo'
) returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $function$
  with venda as (
    select r.contact_id, r.amount_cents, r.occurred_at
    from public.revenue_ledger r
    where r.organization_id = p_org and r.event_type = 'charge'
      and not exists (
        select 1 from public.revenue_ledger e
        where e.organization_id = r.organization_id and e.external_event_id = r.external_event_id
          and e.event_type in ('refund', 'chargeback'))
  ), entrada as (
    select c.id, c.created_at, (c.created_at at time zone p_fuso) as local
    from public.contacts c
    where c.organization_id = p_org and c.created_at >= p_de and c.created_at <= p_ate
      and nullif(c.source_metadata->>'ad_id', '') is not null
  ), lead as (
    select e.local,
           exists (select 1 from venda v where v.contact_id = e.id and v.occurred_at < e.created_at + interval '48 hours') as pagou,
           coalesce((select sum(v.amount_cents) from venda v
                      where v.contact_id = e.id and v.occurred_at < e.created_at + interval '7 days'), 0) as receita
    from entrada e
  ), compradora as (
    select c.id, c.birthdate, sum(v.amount_cents) as receita
    from public.contacts c
    join venda v on v.contact_id = c.id
    where c.organization_id = p_org and v.occurred_at >= p_de and v.occurred_at <= p_ate
    group by c.id, c.birthdate
  ), faixa as (
    select case
             when a < 25 then '18-24' when a < 35 then '25-34' when a < 45 then '35-44'
             when a < 55 then '45-54' when a < 65 then '55-64' else '65+'
           end as faixa,
           receita
    from (select extract(year from age((p_ate at time zone p_fuso)::date, birthdate))::int as a, receita
          from compradora where birthdate is not null) x
    where a >= 18
  )
  select jsonb_build_object(
    'por_hora', coalesce((
      select jsonb_agg(jsonb_build_object('hora', h, 'leads', leads, 'pagaram', pagaram, 'receita_cents', receita) order by h)
      from (select extract(hour from local)::int as h, count(*)::int as leads,
                   count(*) filter (where pagou)::int as pagaram, sum(receita)::bigint as receita
            from lead group by 1) g), '[]'::jsonb),
    'por_dia_da_semana', coalesce((
      select jsonb_agg(jsonb_build_object('dia', d, 'dias', dias, 'leads', leads, 'pagaram', pagaram, 'receita_cents', receita) order by d)
      from (select extract(isodow from local)::int as d, count(distinct local::date)::int as dias, count(*)::int as leads,
                   count(*) filter (where pagou)::int as pagaram, sum(receita)::bigint as receita
            from lead group by 1) g), '[]'::jsonb),
    'por_dia_do_mes', coalesce((
      select jsonb_agg(jsonb_build_object('dia', d, 'dias', dias, 'leads', leads, 'pagaram', pagaram, 'receita_cents', receita) order by d)
      from (select extract(day from local)::int as d, count(distinct local::date)::int as dias, count(*)::int as leads,
                   count(*) filter (where pagou)::int as pagaram, sum(receita)::bigint as receita
            from lead group by 1) g), '[]'::jsonb),
    'idade_de_quem_compra', coalesce((
      select jsonb_agg(jsonb_build_object('faixa', faixa, 'compradoras', n, 'receita_cents', receita) order by faixa)
      from (select faixa, count(*)::int as n, sum(receita)::bigint as receita from faixa group by 1) g), '[]'::jsonb),
    'compradoras', (select count(*)::int from compradora),
    'compradoras_com_idade', (select count(*)::int from faixa)
  );
$function$;

comment on function public.fn_publico_e_momento(uuid, timestamptz, timestamptz, text)
  is 'Público e momento: de quem entrou por anúncio no período, leads, quem pagou em 48 h e receita em 7 dias por hora, dia da semana e dia do mês (fuso da organização); e a idade de quem pagou no período, com a cobertura. SECURITY INVOKER: quem isola a organização são as políticas das tabelas.';

revoke execute on function public.fn_publico_e_momento(uuid, timestamptz, timestamptz, text) from public, anon;
grant  execute on function public.fn_publico_e_momento(uuid, timestamptz, timestamptz, text) to authenticated, service_role;

notify pgrst, 'reload schema';
