-- 1001 — os números dos posts orgânicos do Instagram (lib/publicacoes/numeros.ts): o que a Meta mede de cada post da
-- conta conectada, tenha saído pelo calendário ou pelo celular. A lição da semana é calculada daqui.
create table if not exists public.posts_numeros (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- O id da conta na rede, e não a conexão: reconectar troca a conexão e não pode apagar o histórico.
  conta_ref text not null check (char_length(conta_ref) between 1 and 100),
  media_id text not null check (char_length(media_id) between 1 and 100),
  tipo text not null check (tipo in ('reels', 'feed')),
  legenda text not null default '' check (char_length(legenda) <= 2200),
  link text,
  publicado_em timestamptz not null,
  -- { views, alcance, curtidas, comentarios, salvos, compartilhamentos, segundos_assistidos }; ausente na Meta = null.
  numeros jsonb not null default '{}'::jsonb,
  -- A foto aos 7 dias: compara posts na mesma idade (o acumulado favorece o post antigo).
  numeros_7d jsonb,
  medido_em timestamptz not null default now(),
  constraint posts_numeros_um_por_post unique (organization_id, media_id)
);
create index if not exists posts_numeros_org_data_idx on public.posts_numeros (organization_id, publicado_em desc);

alter table public.posts_numeros enable row level security;
drop policy if exists posts_numeros_select on public.posts_numeros;
create policy posts_numeros_select on public.posts_numeros
  for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
revoke all on public.posts_numeros from anon;
revoke insert, update, delete, truncate on public.posts_numeros from authenticated;

comment on table public.posts_numeros is
  'Os números dos posts orgânicos do Instagram (migration 1001), lidos da Meta pelo cron api/v1/cron/numeros-dos-posts. Escrita só pelo servidor.';
