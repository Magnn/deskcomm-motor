-- 0986 — a voz da área (meditação da semana, "ouvir a leitura", voz das leituras) é gravada em
-- `catalog-photos` (privado, URL assinada), e desde a 0390 o bucket só aceitava image/jpeg e image/png:
-- o upload do MP3 era recusado ("mime type audio/mpeg is not supported") e a cliente via "A voz não está
-- disponível agora". Acrescenta audio/mpeg à lista, sem tirar nada. Idempotente.
update storage.buckets
   set allowed_mime_types = array_append(coalesce(allowed_mime_types, array[]::text[]), 'audio/mpeg')
 where id = 'catalog-photos'
   and allowed_mime_types is not null
   and not ('audio/mpeg' = any (allowed_mime_types));
