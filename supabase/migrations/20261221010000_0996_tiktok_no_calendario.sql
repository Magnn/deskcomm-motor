-- 0996 — TikTok no calendário de posts (lib/channels/tiktok).
--
-- A conta do TikTok entra em contas_de_publicacao (0995) como a do Pinterest: tokens cifrados, `ref` = open_id. O
-- vídeo vai para a CAIXA DE ENTRADA do TikTok da pessoa (Content Posting API, `video.upload`) e ela publica pelo app
-- — o único modo que sai público antes da auditoria do app. As listas só AMPLIAM: nenhuma linha existente passa a violar.
alter table public.contas_de_publicacao drop constraint if exists contas_de_publicacao_rede_check;
alter table public.contas_de_publicacao add constraint contas_de_publicacao_rede_check
  check (rede in ('pinterest', 'kwai', 'tiktok'));
alter table public.contas_de_publicacao drop constraint if exists contas_de_publicacao_pinterest_tem_token;
alter table public.contas_de_publicacao add constraint contas_de_publicacao_pinterest_tem_token
  check (rede not in ('pinterest', 'tiktok') or archived_at is not null or (access_token_encrypted is not null and refresh_token_encrypted is not null));
