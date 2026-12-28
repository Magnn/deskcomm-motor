-- 0995 — Pinterest e Kwai no calendário de posts (lib/publicacoes, lib/channels/pinterest).
--
-- As contas que publicam fora da Meta: o Pinterest (OAuth do app da instalação; pin de foto pela API v5) e o Kwai,
-- que NÃO tem API de postagem — a conta do Kwai é só um nome, e na hora marcada o calendário entrega o vídeo e a
-- legenda para a pessoa postar no celular e marcar "postei" (status `a_postar` até lá).
create table if not exists public.contas_de_publicacao (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rede text not null check (rede in ('pinterest', 'kwai')),
  -- Pinterest: o usuário (@); Kwai: o @ ou o nome que a pessoa deu.
  ref text not null check (char_length(ref) between 1 and 200),
  nome text not null check (char_length(nome) between 1 and 200),
  foto text check (foto is null or char_length(foto) <= 1000),
  -- Cifrados com fn_encrypt_oauth (encryptWebhookSecret); só o servidor lê.
  access_token_encrypted text,
  refresh_token_encrypted text,
  token_expira_em timestamptz,
  conectado_por uuid references auth.users(id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contas_de_publicacao_pinterest_tem_token
    check (rede <> 'pinterest' or archived_at is not null or (access_token_encrypted is not null and refresh_token_encrypted is not null))
);
create unique index if not exists contas_de_publicacao_unica
  on public.contas_de_publicacao (organization_id, rede, lower(ref)) where archived_at is null;

alter table public.contas_de_publicacao enable row level security;
-- Nenhuma policy de propósito: a tela lê pela API (service role, filtrando organization_id), e o token cifrado
-- não tem por que chegar ao navegador pela REST.
revoke all on public.contas_de_publicacao from anon, authenticated;

comment on table public.contas_de_publicacao is
  'Contas do calendário de posts fora da Meta (migration 0995): Pinterest (tokens cifrados, publica pelo cron api/v1/cron/publicacoes) e Kwai (sem API: lembrete para postar à mão). Só o servidor lê e escreve.';

-- O que cada rede precisa além do texto: { "pinterest": { "titulo", "link", "alt" }, "pastas": { "<conta>": "<board_id>" } }.
alter table public.publicacoes add column if not exists detalhes jsonb not null default '{}'::jsonb;

-- `a_postar`: o que saía sozinho já saiu, e falta a pessoa postar no Kwai.
alter table public.publicacoes drop constraint if exists publicacoes_status_check;
alter table public.publicacoes add constraint publicacoes_status_check
  check (status in ('agendado', 'publicando', 'processando', 'publicado', 'parcial', 'falhou', 'cancelado', 'a_postar'));
