-- 0985 — o copiloto do piloto de tráfego (docs/features/piloto-de-trafego.md, fase 2): a proposta do dia é aprovada
-- ou recusada pela pessoa no painel; aprovada, executa na Meta; executada, pode ser desfeita em 24 h. A recusa, com o
-- motivo, é a memória do dono: a mesma proposta não volta por 7 dias. Escrita só pela API do piloto (service role).
alter table public.ads_piloto_decisoes
  add column if not exists executada_em timestamptz,
  add column if not exists executada_por uuid references auth.users(id) on delete set null,
  add column if not exists recusada_em timestamptz,
  add column if not exists recusada_por uuid references auth.users(id) on delete set null,
  add column if not exists motivo_da_recusa text check (motivo_da_recusa is null or length(motivo_da_recusa) <= 300),
  add column if not exists desfeita_em timestamptz,
  add column if not exists erro_da_execucao text;

-- A memória do dono é lida por objeto e ação nas rodadas: só as recusadas.
create index if not exists ads_piloto_decisoes_recusas_idx
  on public.ads_piloto_decisoes (organization_id, recusada_em desc) where recusada_em is not null;

comment on column public.ads_piloto_decisoes.motivo_da_recusa is
  'Copiloto (migration 0985): por que a pessoa recusou a proposta. A mesma proposta (objeto + ação) não volta por 7 dias, e a ficha cita este motivo.';
