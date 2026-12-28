/**
 * O app do TikTok da instalação e o `state` assinado da conexão (a mesma construção do Pinterest, com a finalidade
 * "tiktok": um `state` de uma rede não abre a volta de outra).
 */
import { env } from "@/lib/env";

import { emitirEstado as emitir, verificarEstado as verificar, type EstadoDoInstagram } from "../instagram/estado";
import type { AppDoTiktok } from "./api";

export const CAMINHO_DA_VOLTA_DO_TIKTOK = "/api/v1/tiktok/oauth/callback";

export function appDoTiktok(): AppDoTiktok | null {
  const clientKey = env.TIKTOK_CLIENT_KEY.trim();
  const clientSecret = env.TIKTOK_CLIENT_SECRET.trim();
  const base = (env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  if (!clientKey || !clientSecret || !base) return null;
  return { clientKey, clientSecret, redirectUri: `${base}${CAMINHO_DA_VOLTA_DO_TIKTOK}` };
}

const comFinalidade = (segredo: string): string => {
  const s = segredo?.trim() ?? "";
  return s.length >= 16 ? `${s}:tiktok` : s;
};

export function emitirEstadoDoTiktok(dados: { organizationId: string; userId: string }, opcoes: { segredo: string; agora: Date }): string {
  return emitir(dados, { ...opcoes, segredo: comFinalidade(opcoes.segredo) });
}

export function verificarEstadoDoTiktok(token: string | null | undefined, opcoes: { segredo: string; agora: Date }): EstadoDoInstagram | null {
  return verificar(token, { ...opcoes, segredo: comFinalidade(opcoes.segredo) });
}
