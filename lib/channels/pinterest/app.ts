/**
 * O app do Pinterest da instalação e o `state` assinado da conexão.
 *
 * O `state` é a construção do Instagram (`../instagram/estado.ts`) com o segredo derivado pela finalidade: um
 * `state` emitido para o Pinterest não abre a volta do Messenger nem do Instagram, e vice-versa. A volta chega SEM
 * sessão (cookie `SameSite=Strict`), então organização e pessoa vêm daqui.
 */
import { env } from "@/lib/env";

import { emitirEstado as emitir, verificarEstado as verificar, type EstadoDoInstagram } from "../instagram/estado";
import type { AppDoPinterest } from "./api";

export const CAMINHO_DA_VOLTA_DO_PINTEREST = "/api/v1/pinterest/oauth/callback";

export function appDoPinterest(): AppDoPinterest | null {
  const appId = env.PINTEREST_APP_ID.trim();
  const appSecret = env.PINTEREST_APP_SECRET.trim();
  const base = (env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  if (!appId || !appSecret || !base) return null;
  return { appId, appSecret, redirectUri: `${base}${CAMINHO_DA_VOLTA_DO_PINTEREST}` };
}

/** Segredo curto passa CRU para a construção de lá recusar: o sufixo não pode alongar um segredo fraco. */
const comFinalidade = (segredo: string): string => {
  const s = segredo?.trim() ?? "";
  return s.length >= 16 ? `${s}:pinterest` : s;
};

export function emitirEstadoDoPinterest(dados: { organizationId: string; userId: string }, opcoes: { segredo: string; agora: Date }): string {
  return emitir(dados, { ...opcoes, segredo: comFinalidade(opcoes.segredo) });
}

export function verificarEstadoDoPinterest(token: string | null | undefined, opcoes: { segredo: string; agora: Date }): EstadoDoInstagram | null {
  return verificar(token, { ...opcoes, segredo: comFinalidade(opcoes.segredo) });
}
