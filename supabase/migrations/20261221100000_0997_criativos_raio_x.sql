-- 0997 — O raio-x do vídeo (lib/criativos/raio-x.ts).
--
-- Para cada vídeo de anúncio da própria conta, o que estava na tela e o que se falava em cada segundo do começo,
-- e por que a curva de retenção cai onde cai. O pedido nasce em /app/criativos (status `pendente`), o worker de
-- mídia baixa o vídeo pela Página dona dele, tira os quadros e a fala, pergunta à visão da organização e grava
-- `pronto` com o resultado — ou `falhou` com o motivo em português. Escrita só pelo servidor (service role).
create table if not exists public.criativos_raio_x (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  meta_ad_id text not null check (meta_ad_id ~ '^[0-9]{5,30}$'),
  nome text not null default '',
  -- A curva e o segundo da queda no momento do pedido: o diagnóstico fala da curva que a pessoa estava vendo.
  curva jsonb not null default '[]'::jsonb,
  segundo_da_queda integer check (segundo_da_queda is null or segundo_da_queda between 0 and 60),
  status text not null default 'pendente' check (status in ('pendente', 'pronto', 'falhou')),
  resultado jsonb,
  erro text,
  pedido_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists criativos_raio_x_org_anuncio_idx on public.criativos_raio_x (organization_id, meta_ad_id, created_at desc);

alter table public.criativos_raio_x enable row level security;
drop policy if exists criativos_raio_x_select on public.criativos_raio_x;
create policy criativos_raio_x_select on public.criativos_raio_x
  for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
revoke all on public.criativos_raio_x from anon;
revoke insert, update, delete, truncate on public.criativos_raio_x from authenticated;

comment on table public.criativos_raio_x is
  'O raio-x do vídeo (migration 0997): por que cada vídeo de anúncio perde gente onde perde — quadros e fala do começo, lidos pela visão da organização. Escrita só pelo servidor.';
