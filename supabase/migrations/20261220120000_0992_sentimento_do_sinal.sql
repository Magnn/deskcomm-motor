-- 0992 — O QUE ELA SENTIU: depois de marcar um sinal dele, a cliente diz como ficou com aquilo.
-- Aditiva: coluna nula (sinal antigo segue válido), CHECK só sobre os valores novos.
set local lock_timeout = '5s';
alter table public.area_sinais add column if not exists sentimento text;
alter table public.area_sinais drop constraint if exists area_sinais_sentimento_check;
alter table public.area_sinais add constraint area_sinais_sentimento_check check (
  sentimento is null or sentimento in ('em_paz', 'com_esperanca', 'com_ansiedade', 'com_tristeza', 'com_raiva', 'sem_entender')
);
comment on column public.area_sinais.sentimento is
  'O que ela sentiu com o sinal (migration 0992): em_paz, com_esperanca, com_ansiedade, com_tristeza, com_raiva, sem_entender. Nulo = não disse. Não entra no termômetro; o agente acolhe isto antes de falar da outra pessoa.';
