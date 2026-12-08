-- 0975 — indicação: a cliente indica pelo link pessoal e ganha créditos na área quando a indicada paga a primeira
-- vez (lib/area-do-cliente/indicacao.ts). Liga em settings.area.indicacao (desligada por padrão).
-- O motivo do crédito ganha 'indicacao'.
alter table public.area_creditos drop constraint if exists area_creditos_motivo_check;
alter table public.area_creditos add constraint area_creditos_motivo_check
  check (motivo in ('pacote', 'circulo', 'leitura', 'devolucao', 'ajuste', 'boas_vindas', 'indicacao'));

-- O código de indicação da cliente: o que ela já tem, ou um novo, único na organização, gravado em
-- contacts.custom_fields.indicacao_codigo sem tocar nos outros campos. 6 letras/números sem 0/O/1/I.
create or replace function public.fn_indicacao_codigo(p_org uuid, p_contact uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text;
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_tentativa integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':indicacao_codigo', 0));
  select c.custom_fields->>'indicacao_codigo' into v_codigo
    from public.contacts c where c.organization_id = p_org and c.id = p_contact;
  if not found then
    return null;
  end if;
  if v_codigo is not null then
    return v_codigo;
  end if;
  loop
    v_tentativa := v_tentativa + 1;
    select string_agg(substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::integer, 1), '')
      into v_codigo from generate_series(1, 6);
    exit when not exists (
      select 1 from public.contacts c
       where c.organization_id = p_org and c.custom_fields->>'indicacao_codigo' = v_codigo
    ) or v_tentativa >= 20;
  end loop;
  update public.contacts
     set custom_fields = coalesce(custom_fields, '{}'::jsonb) || jsonb_build_object('indicacao_codigo', v_codigo)
   where organization_id = p_org and id = p_contact;
  return v_codigo;
end;
$$;
revoke execute on function public.fn_indicacao_codigo(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_indicacao_codigo(uuid, uuid) to service_role;

-- O PRÊMIO: a primeira cobrança paga de quem chegou pelo link de alguém dá os créditos a quem indicou, uma vez por
-- pessoa indicada (referência 'indicacao:<contato indicado>', única no extrato). Só banco, nada de rede. Nunca
-- derruba o registro do pagamento: qualquer erro vira aviso no log do Postgres.
create or replace function public.fn_indicacao_premiar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg jsonb;
  v_creditos integer;
  v_codigo text;
  v_quem_indicou uuid;
begin
  if new.event_type <> 'charge' or new.contact_id is null then
    return new;
  end if;
  begin
    select o.settings->'area'->'indicacao' into v_cfg from public.organizations o where o.id = new.organization_id;
    if v_cfg is null or coalesce((v_cfg->>'ativo')::boolean, false) is false then
      return new;
    end if;
    v_creditos := coalesce((v_cfg->>'creditos')::integer, 30);
    if v_creditos < 1 then
      return new;
    end if;
    select upper((regexp_match(m.body, 'c[óo]digo\s+([A-Za-z0-9]{6})', 'i'))[1]) into v_codigo
      from public.messages m
     where m.organization_id = new.organization_id and m.contact_id = new.contact_id and m.direction = 'inbound'
       and m.body ~* 'indica[çc][ãa]o' and m.body ~* 'c[óo]digo\s+[A-Za-z0-9]{6}'
     order by m.created_at asc
     limit 1;
    if v_codigo is null then
      return new;
    end if;
    select c.id into v_quem_indicou from public.contacts c
     where c.organization_id = new.organization_id and c.custom_fields->>'indicacao_codigo' = v_codigo
       and c.id <> new.contact_id
     limit 1;
    if v_quem_indicou is null then
      return new;
    end if;
    perform public.fn_area_creditos_mover(new.organization_id, v_quem_indicou, v_creditos, 'indicacao', 'indicacao:' || new.contact_id::text);
  exception when others then
    raise warning 'fn_indicacao_premiar: % (pagamento %)', sqlerrm, new.id;
  end;
  return new;
end;
$$;
revoke execute on function public.fn_indicacao_premiar() from public, anon, authenticated;

drop trigger if exists trg_indicacao_premiar on public.revenue_ledger;
create trigger trg_indicacao_premiar
  after insert on public.revenue_ledger
  for each row execute function public.fn_indicacao_premiar();
