-- 0984 — o laboratório do piloto de tráfego (docs/features/piloto-de-trafego.md, fase 4): o diário de testes. Quando
-- o piloto decide "trocar o criativo" de um anúncio que vendia e cansou, ele gera uma variação no Estúdio de criativos
-- (`criativos`), sobe PAUSADA ao lado do original e, depois de rodar, julga pela receita real contra o original. O
-- teste fechado guarda o aprendizado — a biblioteca é a lista dos testes fechados, que o Estúdio lê na próxima geração.
-- Escrita só pelo cron `piloto-de-trafego` (service role); quem é da organização lê.
create table if not exists public.ads_piloto_testes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  conta_id text not null check (conta_id ~ '^act_[0-9]{3,30}$'),
  decisao_id uuid references public.ads_piloto_decisoes(id) on delete set null,
  criativo_id uuid references public.criativos(id) on delete set null,
  anuncio_original_id text not null check (anuncio_original_id ~ '^[0-9]{5,30}$'),
  anuncio_original_nome text,
  -- pronto: a variação está na Meta, pausada, esperando alguém ligar; no_ar: rodando; o resto: fechado.
  estado text not null default 'pronto' check (estado in ('pronto', 'no_ar', 'venceu', 'perdeu', 'empatou', 'sem_dado', 'falhou')),
  hipotese text not null,
  regra_de_parada text not null,
  retorno_na_decisao numeric,
  no_ar_em timestamptz,
  encerrado_em timestamptz,
  numeros jsonb not null default '{}'::jsonb,
  aprendizado text,
  created_at timestamptz not null default now()
);
create index if not exists ads_piloto_testes_org_data_idx on public.ads_piloto_testes (organization_id, created_at desc);
-- Um teste aberto por anúncio: duas rodadas simultâneas não geram duas variações do mesmo cansaço.
create unique index if not exists ads_piloto_testes_um_aberto_idx
  on public.ads_piloto_testes (organization_id, anuncio_original_id) where estado in ('pronto', 'no_ar');

alter table public.ads_piloto_testes enable row level security;
drop policy if exists ads_piloto_testes_select on public.ads_piloto_testes;
create policy ads_piloto_testes_select on public.ads_piloto_testes
  for select using ((organization_id in (select public.fn_user_org_ids())) or public.fn_is_platform_admin());
revoke all on public.ads_piloto_testes from anon;
revoke insert, update, delete, truncate on public.ads_piloto_testes from authenticated;

comment on table public.ads_piloto_testes is
  'Piloto de tráfego (migration 0984): o diário de testes do laboratório — variação gerada no Estúdio para um anúncio cansado, subida pausada, julgada pela receita real contra o original; o aprendizado dos fechados é a biblioteca. Escrita só pelo cron.';
