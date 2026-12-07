/**
 * Por onde a campanha fala (migration 0973): pelo número de WhatsApp (com
 * rodízio e o ritmo do número) ou por e-mail (pelo transporte de e-mail da
 * instalação). Espelha o CHECK `campaigns_canal_conhecido`.
 */
export const CANAIS = ["whatsapp", "email"] as const;
export type CanalDaCampanha = (typeof CANAIS)[number];
