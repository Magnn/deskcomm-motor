"use client";

/**
 * A MEDIÇÃO DE USO da área pelo PostHog (`config.analise`, 20/12/2026). Só carrega com a chave configurada.
 *
 * O que esta audiência pede (atendimento esotérico, gente em momento frágil) e por isso não se negocia aqui:
 *  - SEM cookie nem armazenamento no aparelho (`persistence: "memory"`): a identidade é refeita a cada visita pelo id;
 *  - identificada só pelo id do contato: nunca nome, telefone ou e-mail;
 *  - gravação de sessão com TODO texto e TODO campo mascarados (o chat e o diário são íntimos), e o texto dos toques
 *    fora do autocapture;
 *  - o grupo do teste do início enxuto em todo evento, para o funil já sair dividido.
 *
 * Carrega pelo script oficial do PostHog, com a fila do snippet (sem dependência nova no pacote); falha de rede = a
 * área segue sem medir.
 */
import * as React from "react";

import { EVENTO_DE_ABA, type AbaDaArea } from "./_abas";

export interface AnaliseDaArea {
  chave: string;
  host: "https://eu.i.posthog.com" | "https://us.i.posthog.com";
  gravacao: boolean;
  /** O id do contato (uuid). */
  pessoa: string;
  /** Propriedades da pessoa e de todo evento: nada que identifique alguém fora do sistema. */
  props: Record<string, string | number | boolean>;
  abaInicial: AbaDaArea;
}

type PostHog = {
  init: (chave: string, opcoes: Record<string, unknown>) => void;
  identify: (id: string, props?: Record<string, unknown>) => void;
  register: (props: Record<string, unknown>) => void;
  capture: (evento: string, props?: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    posthog?: PostHog;
  }
}

/** O endereço do script: os assets do PostHog moram em `<região>-assets.i.posthog.com`. Puro. */
export function enderecoDoScript(host: AnaliseDaArea["host"]): string {
  return `${host.replace(".i.posthog.com", "-assets.i.posthog.com")}/static/array.js`;
}

/** As opções do `init`: o que protege a cliente mora aqui, num lugar só. Puro. */
export function opcoesDoPostHog(a: Pick<AnaliseDaArea, "host" | "gravacao">): Record<string, unknown> {
  return {
    api_host: a.host,
    persistence: "memory",
    person_profiles: "identified_only",
    capture_pageview: false,
    capture_pageleave: true,
    autocapture: { capture_copied_text: false },
    mask_all_text: true,
    mask_all_element_attributes: true,
    disable_session_recording: !a.gravacao,
    session_recording: { maskAllInputs: true, maskTextSelector: "*" },
    disable_surveys: true,
  };
}

/**
 * A FILA do snippet oficial: `window.posthog` vira um array cujos métodos empilham a chamada, com `_i` guardando o init.
 * O `array.js`, ao chegar, lê `_i` e reexecuta a fila — então tudo pode ser chamado já, antes de o script carregar.
 */
function instalarFila(host: AnaliseDaArea["host"]): PostHog {
  const w = window as unknown as { posthog?: PostHog & { __SV?: number } };
  if (w.posthog?.__SV) return w.posthog;
  const fila = [] as unknown as Array<unknown[]> & Record<string, unknown>;
  const inits: unknown[] = [];
  fila._i = inits;
  for (const m of ["capture", "register", "identify"]) fila[m] = (...args: unknown[]) => void fila.push([m, ...args]);
  fila.init = (chave: string, opcoes: Record<string, unknown>) => void inits.push([chave, opcoes]);
  fila.__SV = 1;
  w.posthog = fila as unknown as PostHog & { __SV: number };
  const s = document.createElement("script");
  s.src = enderecoDoScript(host);
  s.async = true;
  s.crossOrigin = "anonymous";
  document.head.appendChild(s);
  return w.posthog;
}

export function AnaliseNaArea({ a }: { a: AnaliseDaArea }) {
  React.useEffect(() => {
    const ph = instalarFila(a.host);
    ph.init(a.chave, opcoesDoPostHog(a));
    ph.identify(a.pessoa, a.props);
    ph.register(a.props);
    ph.capture("$pageview", { aba: a.abaInicial });
    const aoTrocar = (e: Event) => window.posthog?.capture("$pageview", { aba: (e as CustomEvent<AbaDaArea>).detail });
    window.addEventListener(EVENTO_DE_ABA, aoTrocar);
    return () => window.removeEventListener(EVENTO_DE_ABA, aoTrocar);
    // A configuração não muda durante a visita: medir uma vez por página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
