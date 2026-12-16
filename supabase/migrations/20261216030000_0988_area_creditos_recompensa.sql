-- 0988 — o crédito ganha o motivo 'recompensa': créditos dados por uma ação da cliente na área (ativar o aviso diário,
-- 7 dias de vela acesa), configurados por organização e desligados por padrão. Um motivo só para toda recompensa futura,
-- e a referência diz qual foi. Só AMPLIA a lista: nenhuma linha existente passa a violar.
set local lock_timeout = '5s';
alter table public.area_creditos drop constraint if exists area_creditos_motivo_check;
alter table public.area_creditos add constraint area_creditos_motivo_check
  check (motivo in ('pacote', 'circulo', 'leitura', 'devolucao', 'ajuste', 'boas_vindas', 'indicacao', 'recompensa'));
