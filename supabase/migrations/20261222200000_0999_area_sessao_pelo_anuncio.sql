-- 0999 — entrar na área do cliente pela conversa que o anúncio abre.
--
-- O anúncio pode levar direto ao chat do app (`/c/<org>/conversa`): a pessoa escreve a primeira mensagem sem
-- login, e a área cria a ficha e a sessão dela nesse momento. A sessão precisa da origem "anuncio".
-- Aditiva: só alarga o CHECK. Nenhuma linha existente viola o conjunto novo.
alter table public.area_sessoes drop constraint if exists area_sessoes_origem_check;
alter table public.area_sessoes add constraint area_sessoes_origem_check check (origem in ('convite', 'codigo', 'quiz', 'google', 'anuncio'));
