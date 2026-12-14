-- 0979 — o estúdio de criativos (lib/criativos): cada ângulo gerado ganha um código, e o anúncio que sobe na Meta
-- leva o código no nome. É pelo id do anúncio que a receita volta ao criativo (contacts.source_metadata.ad_id).
create table if not exists public.criativos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  codigo text not null check (codigo ~ '^CR-[A-Z0-9]{5}$'),
  briefing jsonb not null default '{}'::jsonb,
  angulo jsonb not null,
  bloqueios integer not null default 0 check (bloqueios >= 0),
  -- O anúncio vencedor cuja mídia e conjunto foram reaproveitados, e o anúncio criado (pausado) na Meta.
  anuncio_base text check (anuncio_base is null or anuncio_base ~ '^[0-9]{5,30}$'),
  meta_ad_id text check (meta_ad_id is null or meta_ad_id ~ '^[0-9]{5,30}$'),
  publicado_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint criativos_codigo_unico unique (organization_id, codigo)
);
create index if not exists criativos_org_data_idx on public.criativos (organization_id, created_at desc);

alter table public.criativos enable row level security;
drop policy if exists criativos_select on public.criativos;
create policy criativos_select on public.criativos
  for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
revoke all on public.criativos from anon;
revoke insert, update, delete, truncate on public.criativos from authenticated;

comment on table public.criativos is
  'O estúdio de criativos (migration 0979): cada ângulo gerado em /app/criativos, com código CR-XXXXX que vai no nome do anúncio criado (pausado) na Meta. Escrita só pela API (service role).';
