-- 0991 — uso diário da plataforma agregado no banco.
--
-- O painel /admin/usage somava mensagens, conversas e custo de IA lendo as
-- linhas pela REST, que entrega no máximo 1.000 por pedido sem erro. Numa
-- instalação com ~20 mil mensagens e ~25 mil chamadas de IA por dia, o painel
-- mostrava uma fração arbitrária do consumo (medido em 20/12/2026: 30 dias =
-- 292 mil mensagens e 700 mil chamadas de IA; o painel via 1.000 de cada).
-- A agregação no banco custa ~0,8 s para 30 dias de todas as organizações.

create or replace function public.fn_uso_diario_da_plataforma(p_orgs uuid[], p_desde timestamptz)
returns table (
  organization_id uuid,
  dia date,
  mensagens bigint,
  conversas bigint,
  chamadas_de_ia bigint,
  tokens bigint,
  custo_cents numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with m as (
    select x.organization_id, (x.created_at at time zone 'UTC')::date as dia, count(*) as n
    from public.messages x
    where x.organization_id = any (p_orgs) and x.created_at >= p_desde
    group by 1, 2
  ),
  c as (
    select x.organization_id, (x.created_at at time zone 'UTC')::date as dia, count(*) as n
    from public.conversations x
    where x.organization_id = any (p_orgs) and x.created_at >= p_desde
    group by 1, 2
  ),
  l as (
    select x.organization_id, (x.created_at at time zone 'UTC')::date as dia, count(*) as n,
           sum(coalesce(x.input_tokens, 0) + coalesce(x.output_tokens, 0)) as t,
           sum(coalesce(x.cost_cents, 0)) as custo
    from public.llm_calls x
    where x.organization_id = any (p_orgs) and x.created_at >= p_desde
    group by 1, 2
  )
  select organization_id, dia,
         coalesce(m.n, 0), coalesce(c.n, 0), coalesce(l.n, 0), coalesce(l.t, 0)::bigint, coalesce(l.custo, 0)
  from m
  full join c using (organization_id, dia)
  full join l using (organization_id, dia);
$$;

comment on function public.fn_uso_diario_da_plataforma(uuid[], timestamptz) is
  'Uso por organização e dia (UTC) para o painel de plataforma (migration 0991): mensagens, conversas criadas, chamadas de IA, tokens e custo. Agrega no banco porque a REST entrega no máximo 1.000 linhas por pedido, e a soma linha a linha no servidor ficava presa nas primeiras mil. Só o service role chama.';

revoke execute on function public.fn_uso_diario_da_plataforma(uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.fn_uso_diario_da_plataforma(uuid[], timestamptz) to service_role;
