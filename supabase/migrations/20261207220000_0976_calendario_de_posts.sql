-- 0976 — o calendário de posts: post, Reels e Story no Facebook e no Instagram, direto pela Meta (lib/publicacoes).
create table if not exists public.publicacoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  texto text not null default '' check (char_length(texto) <= 5000),
  formato text not null check (formato in ('post', 'reels', 'story')),
  midia_path text check (midia_path is null or char_length(midia_path) between 3 and 300),
  midia_tipo text check (midia_tipo in ('imagem', 'video')),
  -- As contas: linhas de channel_sessions (página do Facebook ou Instagram ligado), conferidas na API.
  contas uuid[] not null check (cardinality(contas) between 1 and 10),
  agendado_para timestamptz not null,
  status text not null default 'agendado'
    check (status in ('agendado', 'publicando', 'processando', 'publicado', 'parcial', 'falhou', 'cancelado')),
  -- Por conta: { "<channel_session_id>": { "rede", "id"?, "link"?, "container"?, "erro"? } }.
  resultado jsonb not null default '{}'::jsonb,
  tentativas integer not null default 0,
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint publicacoes_midia_completa check ((midia_path is null) = (midia_tipo is null))
);
create index if not exists publicacoes_org_data_idx on public.publicacoes (organization_id, agendado_para);
create index if not exists publicacoes_fila_idx on public.publicacoes (agendado_para) where status in ('agendado', 'processando');

alter table public.publicacoes enable row level security;
drop policy if exists publicacoes_select on public.publicacoes;
create policy publicacoes_select on public.publicacoes
  for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
revoke all on public.publicacoes from anon;
revoke insert, update, delete, truncate on public.publicacoes from authenticated;

comment on table public.publicacoes is
  'O calendário de posts (migration 0976): post, Reels ou Story agendado para páginas do Facebook e contas do Instagram conectadas (channel_sessions meta_messenger). Quem publica é o cron api/v1/cron/publicacoes, pela Graph API da Meta. Escrita só pela API (service role).';

-- A mídia dos posts: pública porque a Meta baixa o arquivo pelo endereço (image_url/video_url).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('publicacoes', 'publicacoes', true, 314572800, array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
