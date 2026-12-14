-- 0978 — entrar na área do cliente com o Google.
--
-- A sessão da área (`area_sessoes`) guarda de onde ela nasceu: o link pessoal ("convite"), o código
-- por e-mail ("codigo") ou a compra de um quiz ("quiz"). O botão "Entrar com Google" abre uma
-- sessão nova pelo e-mail que o Google confirmou, e precisa da origem "google".
-- Aditiva: só alarga o CHECK. Nenhuma linha existente viola o conjunto novo.
alter table public.area_sessoes drop constraint if exists area_sessoes_origem_check;
alter table public.area_sessoes add constraint area_sessoes_origem_check check (origem in ('convite', 'codigo', 'quiz', 'google'));
