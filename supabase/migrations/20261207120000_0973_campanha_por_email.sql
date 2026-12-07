-- 0973 · A campanha também sai por E-MAIL.
--
-- ─── O que entra ────────────────────────────────────────────────────────────
-- `campaigns.canal`: 'whatsapp' (o de sempre, e o padrão de toda campanha que
-- já existe) ou 'email'. A campanha de e-mail reaproveita TODO o resto do
-- módulo — público, prévia, lista de exclusão, base legal, ritmo próprio,
-- máquina de estados, métricas —, e por isso é uma coluna e não uma tabela nova:
-- duas tabelas de campanha dariam duas máquinas de estado que divergem no
-- primeiro conserto.
--
-- No e-mail não há número: `channel_session_id` passa a aceitar nulo, e o CHECK
-- `campaigns_canal_coerente` garante o par certo — WhatsApp SEMPRE com número,
-- e-mail NUNCA com número e sempre com conteúdo de texto (modelo aprovado e
-- fluxo são coisas do WhatsApp). A FK composta `(organization_id,
-- channel_session_id)` continua valendo para quem tem número; com o número nulo
-- ela não se aplica (MATCH SIMPLE), que é o que se quer.
--
-- `email_subject` e `email_reply_to`: o assunto, e para onde vai a resposta de
-- quem clica em "responder". Sem `email_reply_to` a resposta iria para o
-- remetente da instalação, que costuma ser um endereço que ninguém lê.
--
-- ─── O que NÃO entra ────────────────────────────────────────────────────────
-- Nenhuma coluna de descadastro: quem clica em "descadastrar" no rodapé fica
-- marcado em `contacts.consent.email_marketing.unsubscribed_at` (jsonb livre,
-- como a recusa de marketing que já mora ali), e o veto é lido pela mesma
-- função pura que decide os outros (`lib/campanhas/elegibilidade.ts`).
--
-- `lock_timeout`: `campaigns` é lida a cada minuto pelo cron de campanha; o
-- ALTER pede lock exclusivo e não pode enfileirar atrás de uma leitura longa
-- segurando todo mundo atrás dele.

set local lock_timeout = '5s';

alter table public.campaigns
  add column if not exists canal text not null default 'whatsapp',
  add column if not exists email_subject text,
  add column if not exists email_reply_to text;

alter table public.campaigns
  alter column channel_session_id drop not null;

alter table public.campaigns
  drop constraint if exists campaigns_canal_conhecido;
alter table public.campaigns
  add constraint campaigns_canal_conhecido check (canal in ('whatsapp', 'email'));

alter table public.campaigns
  drop constraint if exists campaigns_canal_coerente;
alter table public.campaigns
  add constraint campaigns_canal_coerente check (
    (canal = 'whatsapp' and channel_session_id is not null)
    or (canal = 'email' and channel_session_id is null and content_kind = 'text')
  );

alter table public.campaigns
  drop constraint if exists campaigns_email_subject_tamanho;
alter table public.campaigns
  add constraint campaigns_email_subject_tamanho check (email_subject is null or char_length(email_subject) <= 200);

alter table public.campaigns
  drop constraint if exists campaigns_email_reply_to_formato;
alter table public.campaigns
  add constraint campaigns_email_reply_to_formato check (
    email_reply_to is null or email_reply_to ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  );

comment on column public.campaigns.canal is
  'Por onde a campanha fala: whatsapp (pelo número de channel_session_id, com rodízio) ou email (pelo transporte de e-mail da instalação, sem número). Espelhado em lib/campanhas/canal.ts.';
comment on column public.campaigns.email_subject is
  'Assunto do e-mail (só no canal email). Aceita as mesmas variáveis do corpo.';
comment on column public.campaigns.email_reply_to is
  'Para onde vai a resposta de quem clica em responder (só no canal email). Nulo = o remetente da instalação.';
comment on column public.campaign_recipients.recipient_address is
  'Endereço congelado no snapshot: telefone (WhatsApp), identidade na conta (canal por conversa) ou e-mail (canal email). Nunca sai em log (a doutrina proíbe PII em log); quem precisa correlacionar usa o id.';

notify pgrst, 'reload schema';
