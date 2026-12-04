-- 0972 · Publicar a versão do agente só se a versão no ar é a que quem publica viu.

set lock_timeout = '5s';

-- Publicar só se a versão no ar é a que quem publica viu (04/12/2026).
-- A troca é atômica: a linha do agente fica travada da conferência até o fim da publicação, que roda na mesma
-- transação. `p_expected_published_version_id` nulo = espera que nenhuma versão esteja publicada.
-- Por quê: duas sessões preparando versões em paralelo — a segunda publicava por cima da primeira e a regra
-- nova sumia sem aviso; e uma publicação no meio do teste A/B abandonava o teste em silêncio.
create or replace function public.fn_publish_ai_agent_version_se_no_ar(
  p_org_id uuid, p_agent_id uuid, p_version_id uuid, p_expected_published_version_id uuid,
  p_platform_credential_verified boolean default false)
returns table(agent_id uuid, version_id uuid, previous_version_id uuid, published_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_no_ar uuid;
begin
  select a.published_version_id into v_no_ar
    from public.ai_agents a
   where a.id = p_agent_id and a.organization_id = p_org_id
   for update;
  if not found then
    raise exception 'agent_not_found' using errcode = 'P0001';
  end if;
  if v_no_ar is distinct from p_expected_published_version_id then
    raise exception 'published_version_changed' using errcode = 'P0001';
  end if;
  return query
    select * from public.fn_publish_ai_agent_version(p_org_id, p_agent_id, p_version_id, p_platform_credential_verified, null);
end;
$$;
revoke all on function public.fn_publish_ai_agent_version_se_no_ar(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.fn_publish_ai_agent_version_se_no_ar(uuid, uuid, uuid, uuid, boolean) to service_role;
