-- 0998 — nota antes de postar: o raio-x também de um vídeo ENVIADO, que ainda não foi ao ar.
-- O vídeo não fica guardado (a rota processa na memória e descarta); a linha registra o pedido e a análise.
-- `origem='anuncio'` exige o anúncio; `origem='envio'` não tem anúncio.
alter table public.criativos_raio_x alter column meta_ad_id drop not null;
alter table public.criativos_raio_x add column if not exists origem text not null default 'anuncio';

alter table public.criativos_raio_x drop constraint if exists criativos_raio_x_origem_check;
alter table public.criativos_raio_x add constraint criativos_raio_x_origem_check
  check (origem in ('anuncio', 'envio'));

alter table public.criativos_raio_x drop constraint if exists criativos_raio_x_alvo_check;
alter table public.criativos_raio_x add constraint criativos_raio_x_alvo_check
  check (origem = 'envio' or meta_ad_id is not null);

comment on column public.criativos_raio_x.origem is
  'anuncio = raio-x de um vídeo de anúncio com curva real; envio = nota antes de postar de um vídeo enviado (estimativa).';
