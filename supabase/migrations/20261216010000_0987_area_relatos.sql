-- 0987 — "ACONTECEU?": a cliente conta se o trabalho deu resultado, e a história vira depoimento.
--
-- Pedido do dono em 15/12/2026 (elevar o app meumisterio.com; "depoimento mora dentro da compra"). A coleta pela
-- conversa (`lib/contexto/depoimento-coletado.ts`) não trouxe nenhum áudio desde 03/12: pedir pelo app, no momento
-- do resultado, em um toque. Uma resposta por compra (índice único). Só o servidor lê e escreve; a empresa publica
-- pela aba Depoimentos, que copia o texto para `organizations.settings.area.depoimentos`.
--
-- Aditiva e idempotente; `lock_timeout` de 5 s.

set lock_timeout = '5s';

create table if not exists public.area_relatos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  compra_id uuid not null references public.revenue_ledger(id) on delete cascade,
  produto text not null check (char_length(produto) between 1 and 200),
  aconteceu boolean not null,
  texto text check (texto is null or char_length(texto) between 3 and 400),
  pode_mostrar boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists area_relatos_uma_por_compra_idx on public.area_relatos (organization_id, contact_id, compra_id);
create index if not exists area_relatos_org_idx on public.area_relatos (organization_id, created_at desc) where aconteceu and pode_mostrar;

comment on table public.area_relatos is
  'O "Aconteceu?" da área do cliente (migration 0987): dias depois de comprar, ela diz se aconteceu; se sim, conta em uma frase e autoriza (ou não) mostrar sem o nome. Uma resposta por compra. Quem publica é a empresa, pela aba Depoimentos. Só o servidor lê e escreve.';

alter table public.area_relatos enable row level security;
revoke all on public.area_relatos from anon, authenticated;
