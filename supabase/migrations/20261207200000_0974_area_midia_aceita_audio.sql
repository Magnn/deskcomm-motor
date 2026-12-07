-- 0974 — a mídia da área aceita áudio: os depoimentos que a cliente gravou e autorizou aparecem nas páginas dos
-- quizzes (aba Depoimentos, lib/area-do-cliente/depoimentos.ts). Só acrescenta tipos; nada que já está no bucket muda.
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'audio/*']
 where id = 'area-midia';
