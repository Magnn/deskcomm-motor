/**
 * Tipos de mensagem cujo conteúdo vira TEXTO antes de o agente responder
 * (áudio → transcrição, imagem → descrição, documento → extração).
 *
 * Vive fora do worker porque duas peças precisam da MESMA resposta e não podem
 * discordar: o worker que deriva e o drain que decide se vale esperar a
 * derivação antes de despachar o turno. Duas listas separadas divergiriam no
 * primeiro tipo novo, e o sintoma seria o agente respondendo "não consigo
 * ouvir" só para um formato.
 */
export const TIPOS_DERIVAVEIS: ReadonlySet<string> = new Set([
  "audio",
  "image",
  "document",
  "video",
  // Figurinha é imagem (.webp): lida pela mesma visão. Antes a agente recebia só "[sticker]" — medido 27/11–04/12,
  // 131 figurinhas no número oficial sem que ela soubesse se era um coração, uma risada ou um "obrigada" (04/12/2026).
  "sticker",
]);

/** Estados finais de `messages.media_derived_status` — não há o que esperar. */
export const DERIVACAO_TERMINADA: ReadonlySet<string> = new Set(["ready", "failed"]);
