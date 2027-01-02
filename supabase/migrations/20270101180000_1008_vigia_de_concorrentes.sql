-- 1008 — a vigia de concorrentes (lib/criativos/vigia.ts): as marcas que a organização acompanha e, de cada anúncio
-- delas que alguém enviou, a estrutura lida e as datas em que foi visto no ar. Nada é buscado na Meta: quem olha é a
-- pessoa. O vídeo ou print não é guardado.
set lock_timeout = '5s';

create table if not exists public.concorrentes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  -- O número da página na Biblioteca de Anúncios; sem ele, o botão procura pelo nome.
  pagina_id text check (pagina_id ~ '^[0-9]{5,30}$'),
  olhado_em timestamptz,
  created_at timestamptz not null default now(),
  -- Alvo da FK composta: o anúncio nunca aponta para a marca de outra organização.
  constraint concorrentes_id_org_key unique (id, organization_id)
);
create unique index if not exists concorrentes_nome_por_org_idx on public.concorrentes (organization_id, lower(nome));

create table if not exists public.concorrente_anuncios (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  concorrente_id uuid not null,
  -- A "Identificação da biblioteca" impressa no anúncio; ausente em vídeo enviado.
  biblioteca_id text check (biblioteca_id ~ '^[0-9]{5,30}$'),
  -- `dissecacaoSchema` e os achados do fiscal (lib/criativos/concorrente.ts).
  dissecacao jsonb not null,
  riscos jsonb not null default '[]'::jsonb,
  no_ar_desde date,
  visto_em timestamptz not null default now(),
  saiu_em timestamptz,
  created_at timestamptz not null default now(),
  constraint concorrente_anuncios_marca_fkey foreign key (concorrente_id, organization_id)
    references public.concorrentes (id, organization_id) on delete cascade,
  constraint concorrente_anuncios_um_por_biblioteca unique (organization_id, concorrente_id, biblioteca_id)
);

alter table public.concorrentes enable row level security;
alter table public.concorrente_anuncios enable row level security;
drop policy if exists concorrentes_select on public.concorrentes;
create policy concorrentes_select on public.concorrentes
  for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
drop policy if exists concorrente_anuncios_select on public.concorrente_anuncios;
create policy concorrente_anuncios_select on public.concorrente_anuncios
  for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
revoke all on public.concorrentes, public.concorrente_anuncios from anon;
revoke insert, update, delete, truncate on public.concorrentes, public.concorrente_anuncios from authenticated;

comment on table public.concorrentes is
  'As marcas que a organização acompanha na Biblioteca de Anúncios (migration 1008). Escrita só pelo servidor.';
comment on table public.concorrente_anuncios is
  'Anúncios de concorrentes enviados pela equipe (migration 1008): a estrutura lida e quando foi visto no ar. Escrita só pelo servidor.';
