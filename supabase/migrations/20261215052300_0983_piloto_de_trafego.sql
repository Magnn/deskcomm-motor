-- 0983 — a memória do piloto de tráfego (docs/features/piloto-de-trafego.md), fase 1: a linha do tempo da conta de
-- anúncios, a ficha viva do dia e as decisões em modo sombra. Escritas só pelo cron `piloto-de-trafego` (service role);
-- quem é da organização lê.

-- A linha do tempo: toda mudança na conta, de quem a fez (Gerenciador, AcassIA, a própria Meta), com o antes e o depois.
create table if not exists public.ads_linha_do_tempo (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  conta_id text not null check (conta_id ~ '^act_[0-9]{3,30}$'),
  ocorrido_em timestamptz not null,
  evento text not null,
  objeto_tipo text,
  objeto_id text,
  objeto_nome text,
  autor text,
  aplicativo text,
  antes text,
  depois text,
  detalhe jsonb not null default '{}'::jsonb,
  -- Identidade do evento na plataforma: a leitura horária repete a janela sem duplicar.
  chave text not null,
  created_at timestamptz not null default now(),
  constraint ads_linha_do_tempo_chave_unica unique (organization_id, chave)
);
create index if not exists ads_linha_do_tempo_org_data_idx on public.ads_linha_do_tempo (organization_id, ocorrido_em desc);

-- A ficha viva: uma página por conta e dia, refeita na rodada da manhã. É a primeira coisa que o piloto lê.
create table if not exists public.ads_piloto_fichas (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  conta_id text not null check (conta_id ~ '^act_[0-9]{3,30}$'),
  dia date not null,
  modo text not null check (modo in ('sombra', 'copiloto', 'piloto')),
  ficha jsonb not null,
  texto text not null,
  created_at timestamptz not null default now(),
  constraint ads_piloto_fichas_dia_unico unique (organization_id, conta_id, dia)
);

-- As decisões: o que o piloto fez ou faria, por quê, com os números do momento; e, 7 dias depois, se se confirmou.
create table if not exists public.ads_piloto_decisoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  conta_id text not null check (conta_id ~ '^act_[0-9]{3,30}$'),
  dia date not null,
  modo text not null check (modo in ('sombra', 'copiloto', 'piloto')),
  objeto_tipo text not null check (objeto_tipo in ('anuncio', 'campanha')),
  objeto_id text not null,
  objeto_nome text,
  acao text not null,
  motivo text not null,
  numeros jsonb not null default '{}'::jsonb,
  executada boolean not null default false,
  avaliada_em timestamptz,
  acertou boolean,
  created_at timestamptz not null default now(),
  constraint ads_piloto_decisoes_dia_unico unique (organization_id, conta_id, dia, objeto_tipo, objeto_id)
);
create index if not exists ads_piloto_decisoes_org_dia_idx on public.ads_piloto_decisoes (organization_id, dia desc);

do $$
declare t text;
begin
  foreach t in array array['ads_linha_do_tempo', 'ads_piloto_fichas', 'ads_piloto_decisoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin())',
      t || '_select', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;

comment on table public.ads_linha_do_tempo is
  'Piloto de tráfego (migration 0983): toda mudança na conta de anúncios, lida da plataforma de hora em hora. Escrita só pelo cron (service role).';
comment on table public.ads_piloto_fichas is
  'Piloto de tráfego (migration 0983): a ficha viva do dia por conta — o resumo que o piloto lê antes de decidir. Escrita só pelo cron.';
comment on table public.ads_piloto_decisoes is
  'Piloto de tráfego (migration 0983): o que o piloto fez ou faria (modo sombra), o motivo e os números; avaliada 7 dias depois. Escrita só pelo cron.';
