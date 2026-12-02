-- 0971 · A agente aprende sozinha: teste A/B do roteiro, decidido pela receita.
--
-- O aprendizado com vendas (`lib/agent-engine/flywheel/vendas.ts`) já tirava lições das conversas
-- que viraram compra, mas só as propunha, e a fila parou com 4 propostas que ninguém aplicou. Com o
-- aprendizado automático ligado no agente (`ai_agents.config.aprendizado.automatico`), as lições
-- viram uma versão DESAFIANTE, que atende metade dos contatos novos; a outra metade fica com a versão
-- no ar. Ganha a que trouxer mais receita por contato em 72 h (`lib/agent-engine/flywheel/experimento.ts`).
--
-- `agent_experiments`: um experimento por vez por agente (índice único parcial). `agent_experiment_contacts`:
-- o braço de cada contato, gravado no primeiro turno — a população exata da comparação.
-- Só o servidor lê e escreve (RLS ligada, sem policy).
--
-- Aditiva: tabelas novas, nada a preencher.

set lock_timeout = '5s';

create table if not exists public.agent_experiments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  agent_id uuid not null references public.ai_agents(id) on delete cascade,
  champion_version_id uuid not null references public.ai_agent_versions(id) on delete cascade,
  challenger_version_id uuid references public.ai_agent_versions(id) on delete cascade,
  proposal_ids uuid[] not null default '{}',
  status text not null default 'running',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint agent_experiments_status_conhecido
    check (status in ('running', 'promoted', 'discarded', 'abandoned', 'no_lessons')),
  constraint agent_experiments_running_tem_desafiante
    check (status <> 'running' or challenger_version_id is not null)
);

create unique index if not exists agent_experiments_um_rodando_uk
  on public.agent_experiments (agent_id) where status = 'running';
create index if not exists agent_experiments_org_idx
  on public.agent_experiments (organization_id, created_at desc);

alter table public.agent_experiments enable row level security;
revoke all on public.agent_experiments from anon, authenticated;
grant select, insert, update, delete on public.agent_experiments to service_role;

comment on table public.agent_experiments is
  'Teste A/B do roteiro: versão no ar (campeã) contra versão com as lições do aprendizado com vendas (desafiante), sorteada por contato novo; decide pela receita por contato. Server-side only. Migration 0971.';

create table if not exists public.agent_experiment_contacts (
  experiment_id uuid not null references public.agent_experiments(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  arm text not null,
  assigned_at timestamptz not null default now(),
  primary key (experiment_id, contact_id),
  constraint agent_experiment_contacts_arm_conhecido check (arm in ('champion', 'challenger'))
);

create index if not exists agent_experiment_contacts_org_idx
  on public.agent_experiment_contacts (organization_id, assigned_at desc);

alter table public.agent_experiment_contacts enable row level security;
revoke all on public.agent_experiment_contacts from anon, authenticated;
grant select, insert, update, delete on public.agent_experiment_contacts to service_role;

comment on table public.agent_experiment_contacts is
  'Em que braço do teste A/B do roteiro cada contato caiu (gravado no primeiro turno dele). Server-side only. Migration 0971.';

reset lock_timeout;
