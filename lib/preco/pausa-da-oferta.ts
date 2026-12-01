/**
 * A PAUSA DA OFERTA NA CONVERSA — o único relógio da venda dentro do turno. Decisão do dono, 27/11/2026: a oferta
 * sai sempre que o assunto encaixar; só dá um tempo quando a pessoa recusa ou diz que está sem dinheiro, e na volta
 * vem o passo menor (mais barato ou entrada). É a mesma régua da oferta proativa (`pausaDaOferta`). Pura.
 */
import { RECUSA_PADRAO, SEM_DINHEIRO_PADRAO } from "@/lib/oferta-proativa/config";
import { ehRecusaDaOferta } from "@/lib/opt-out/deteccao";

import { falaPedeAChave } from "./pediu-a-chave";

/** shortcut: fixo no turno; a oferta proativa lê `pausa_apos_recusa_horas` da configuração. Ligar à config quando outra org pedir outro tempo. */
export const PAUSA_NA_CONVERSA_HORAS = 24;

export interface FalaDatada {
  direction: string;
  body?: string | null;
  sent_at?: string | null;
}

const RE_RECUSA = new RegExp(RECUSA_PADRAO, "i");
const RE_SEM_DINHEIRO = new RegExp(SEM_DINHEIRO_PADRAO, "i");

/** A fala é um não à oferta ou um "sem dinheiro". */
export function ehNaoOuSemDinheiro(texto: string | null | undefined): boolean {
  if (!texto) return false;
  return RE_RECUSA.test(texto) || RE_SEM_DINHEIRO.test(texto) || ehRecusaDaOferta(texto);
}

const RE_VALOR_PESOU = /\bcaro\b|n[ãa]o cabe|valor alto|muito dinheiro|desconto|mais barat|abaix(a|ar)|faz por menos|tem como (diminuir|baixar)/i;

/**
 * Ela reclamou do valor ou falou de dinheiro (alguma fala, separadas por " / "). Só então a régua oferece valor menor ou
 * pergunta quanto cabe: medido em 28/11/2026, um cliente que tinha escrito "até mesmo se tiver custos" ouviu, dormindo,
 * "quanto cabe hoje?" à 00h28 e o trabalho de R$ 130 por R$ 60 às 05h28 — desconto que ninguém pediu.
 */
export function reclamouDoValor(falas: string | null | undefined): boolean {
  return !!falas && falas.split(" / ").some((f) => RE_SEM_DINHEIRO.test(f) || RE_VALOR_PESOU.test(f));
}

/** Ela disse que está sem dinheiro nesta fala. */
export const ehSemDinheiro = (texto: string | null | undefined): boolean => !!texto && RE_SEM_DINHEIRO.test(texto);

/**
 * Ela disse não ou "sem dinheiro" nas últimas `PAUSA_NA_CONVERSA_HORAS` e não pediu, depois disso, para pagar? Fala sem
 * hora conta como agora: na dúvida, dá o tempo. A pausa só tira da mesa a oferta recusada (ver `blocoDaPausaDaVenda`):
 * outra oferta pode vir em seguida. E acaba quando ela pede a chave (`falaPedeAChave`).
 */
export function emPausaDaOferta(mensagens: readonly FalaDatada[], agora: Date = new Date()): boolean {
  const desde = agora.getTime() - PAUSA_NA_CONVERSA_HORAS * 3_600_000;
  let emPausa = false;
  for (const m of mensagens) {
    if (m.direction !== "inbound") continue;
    if (falaPedeAChave(m.body)) emPausa = false;
    else if (ehNaoOuSemDinheiro(m.body) && (!m.sent_at || Number.isNaN(Date.parse(m.sent_at)) || Date.parse(m.sent_at) >= desde)) {
      emPausa = true;
    }
  }
  return emPausa;
}
