-- 1004 — OS ADICIONAIS DA LEITURA DA MÃO: "As duas mãos" e "Uma pergunta sobre a leitura".
--
-- Pedido do dono em 29/12/2026: no checkout da leitura da mão entram itens a mais, desmarcados, como no
-- carrinho de um app de entrega. Os dois são digitais e entregues na hora pela IA:
--   - as duas mãos: depois de pagar, ela fotografa a OUTRA mão e recebe a leitura das duas lado a lado
--     (a foto da primeira não é guardada, então a comparação parte do texto da primeira leitura);
--   - uma pergunta: ela escreve uma pergunta sobre a leitura e recebe a resposta ali mesmo.
--
-- Uma coluna de "pago" por adicional, gravada com `is null` (o aviso da Stripe pode chegar duas vezes, e duas
-- cobranças abertas não podem apagar uma à outra). A entrega fica em colunas próprias, escritas uma vez.
--
-- Aditiva e idempotente: só colunas anuláveis, sem reescrever a tabela.

set lock_timeout = '5s';

alter table public.area_maos add column if not exists duas_maos_pago_at timestamptz;
alter table public.area_maos add column if not exists outra_mao jsonb;
alter table public.area_maos add column if not exists pergunta_pago_at timestamptz;
alter table public.area_maos add column if not exists pergunta text;
alter table public.area_maos add column if not exists resposta text;

alter table public.area_maos drop constraint if exists area_maos_pergunta_tamanho;
alter table public.area_maos add constraint area_maos_pergunta_tamanho check (pergunta is null or char_length(pergunta) <= 600);

comment on column public.area_maos.duas_maos_pago_at is
  'Adicional "As duas mãos" pago (migration 1004): libera uma foto da outra mão, lida em comparação com a primeira.';
comment on column public.area_maos.outra_mao is
  'A leitura da outra mão (migration 1004): { visto, leitura }. Escrita uma vez, depois do adicional pago.';
comment on column public.area_maos.pergunta_pago_at is
  'Adicional "Uma pergunta sobre a leitura" pago (migration 1004).';
