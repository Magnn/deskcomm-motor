-- 0990 — SINAIS DELE: o que a cliente registra na área sobre a outra pessoa e o evento 'sinal_registrado'.
-- A tabela é só do servidor (como o diário); a lista de eventos só AMPLIA: nenhuma linha existente passa a violar.
set local lock_timeout = '5s';
create table if not exists public.area_sinais (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  tipo text not null check (tipo in ('mandou_mensagem', 'respondeu_rapido', 'ligou', 'reagiu_ou_curtiu', 'apareceu', 'perguntou_de_mim', 'desbloqueou', 'sonhei', 'visualizou_sem_responder', 'sumiu', 'vi_com_outra', 'bloqueou')),
  created_at timestamptz not null default now()
);
create index if not exists area_sinais_pessoa_idx on public.area_sinais (organization_id, contact_id, created_at desc);

comment on table public.area_sinais is
  'Sinais dele (migration 0990): o que a cliente registra na área sobre a outra pessoa (mandou mensagem, sumiu...), de onde sai o termômetro dela e o bloco que o agente lê. Só o servidor lê e escreve.';

alter table public.area_sinais enable row level security;
revoke all on public.area_sinais from anon, authenticated;

alter table public.area_eventos drop constraint if exists area_eventos_tipo_check;
alter table public.area_eventos add constraint area_eventos_tipo_check check (tipo in (
  'convite_criado', 'entrou', 'visitou', 'material_aberto', 'servico_visto', 'checkout_clicado', 'desejo', 'email_salvo', 'saiu', 'carta_do_dia', 'diario_escrito', 'aniversario_salvo', 'circulo_checkout', 'circulo_ativado', 'pergunta_enviada', 'presente_checkout', 'presente_pago', 'presente_usado', 'ano_pessoal_checkout', 'ano_pessoal_pago', 'etapa_feita', 'leitura_checkout', 'leitura_paga', 'leitura_revelada', 'creditos_checkout', 'creditos_pagos', 'aviso_ligado', 'aviso_desligado', 'perfil_salvo', 'simpatia_checkout', 'simpatia_paga', 'simpatia_feita', 'contribuicao_checkout', 'contribuicao_paga', 'sinastria_checkout', 'sinastria_paga', 'quiz_checkout', 'quiz_pago', 'mao_lida', 'mao_checkout', 'mao_paga', 'sonho_lido', 'sonho_checkout', 'sonho_pago', 'plano_checkout', 'plano_ativado', 'mapa_lido', 'mapa_checkout', 'mapa_pago', 'indicacao_clicada', 'sinal_registrado'
));
