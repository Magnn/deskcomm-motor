/**
 * O REGISTRO DA VIGIA: a lista única de detectores. Detector novo entra aqui e ganha caso em `tests/vigia/casos.ts`;
 * o teste exige que cada caso seja achado só pelo detector dele, e é isso que impede dois ângulos de se sobreporem.
 */
import {
  EMPURROU_VALOR,
  ENTRADA_NAO_FECHADA,
  INSISTIU_DEPOIS_DO_NAO,
  PEDIU_PARA_PAGAR_SEM_MEIO,
  PRECO_FORA_DA_TABELA,
  PROMETEU_E_NAO_MANDOU,
  type Achado,
  type Detector,
  type PrecoDaVigia,
} from "./detectores";
import type { MensagemDaVigia } from "./leitura";

export const DETECTORES: readonly Detector[] = [
  ENTRADA_NAO_FECHADA,
  INSISTIU_DEPOIS_DO_NAO,
  EMPURROU_VALOR,
  PEDIU_PARA_PAGAR_SEM_MEIO,
  PROMETEU_E_NAO_MANDOU,
  PRECO_FORA_DA_TABELA,
];

export function vigiar(mensagens: readonly MensagemDaVigia[], preco: PrecoDaVigia, catalogo?: unknown): Achado[] {
  return DETECTORES.flatMap((d) => d.detectar(mensagens, preco, catalogo));
}

export type { Achado, Detector, PrecoDaVigia, MensagemDaVigia };
