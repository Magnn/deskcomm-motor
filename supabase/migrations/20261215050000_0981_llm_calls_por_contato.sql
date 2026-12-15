-- 0981 — CUSTO DE IA POR CONTATO: índice em llm_calls (organization_id, contact_id).
-- O resumo da cliente no painel da conversa soma `llm_calls` de UM contato. Sem este índice a soma
-- varria a tabela inteira da organização (1,27 milhão de linhas medidas em 15/12/2026) a cada painel aberto.
-- Em produção grande, crie antes com `create index concurrently if not exists` (mesmo nome): aqui vira no-op.
create index if not exists llm_calls_contato_idx
  on public.llm_calls (organization_id, contact_id)
  where contact_id is not null;
