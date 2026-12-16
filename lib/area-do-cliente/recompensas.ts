/**
 * AS RECOMPENSAS DA ÁREA — créditos por uma ação que faz a cliente voltar. Configuradas por organização
 * (`area.recompensas`), desligadas por padrão, e só valem com os créditos ligados.
 *
 *   • aviso: ativar o aviso diário no celular. O gatilho do hábito — e medido em 15/12/2026 na operação real: 0 de
 *     177 pessoas que entraram tinham ativado. Uma vez por pessoa, para sempre (é o "Kwai paga para ficar na tela de
 *     bloqueio", às claras).
 *   • sete_dias: a cada 7 dias seguidos revelando a carta do dia. A sequência perdoa UM dia de falta a cada 7 contados
 *     (a "vela de reserva": perder tudo por um dia ruim afasta mais do que segura). É a sequência do Duolingo; ele
 *     publica que quem chega a 7 dias tem 2,4× mais chance de voltar no dia seguinte.
 *
 * Os créditos saem SEMPRE por `fn_area_creditos_mover`, idempotente pela referência: a mesma recompensa não paga duas vezes.
 */

/** Quantos dias o perdão cobre: um dia de falta a cada tantos dias contados. */
const DIAS_POR_RESERVA = 7;

export interface Sequencia {
  /** Dias seguidos contados (o dia perdoado não conta). */
  seguidos: number;
  /** A carta de hoje já foi revelada. */
  hojeFeito: boolean;
  /** Quantos dias faltam para o próximo presente de 7. */
  faltamParaOPresente: number;
}

const diaAnterior = (dia: string): string => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * A sequência de dias com a carta revelada, contada de hoje (ou de ontem, se hoje ainda não) para trás. `dias` são datas
 * locais `AAAA-MM-DD` (no fuso da empresa), em qualquer ordem, repetidas ou não. Pura.
 */
export function sequenciaDeDias(dias: readonly string[], hoje: string): Sequencia {
  const feitos = new Set(dias);
  const hojeFeito = feitos.has(hoje);
  let dia = hojeFeito ? hoje : diaAnterior(hoje);
  let seguidos = 0;
  let reservas = 0;
  if (feitos.has(dia)) {
    for (let guarda = 0; guarda < 400; guarda += 1) {
      if (feitos.has(dia)) {
        seguidos += 1;
      } else if (reservas < Math.floor(seguidos / DIAS_POR_RESERVA) + 1 && feitos.has(diaAnterior(dia))) {
        // Um buraco de UM dia, com dia feito antes dele: perdoado (uma reserva a cada 7 contados).
        reservas += 1;
      } else {
        break;
      }
      dia = diaAnterior(dia);
    }
  }
  return { seguidos, hojeFeito, faltamParaOPresente: 7 - (seguidos % 7) };
}

/** Esta revelação completou mais 7 dias? (só no dia em que acontece, para o presente sair uma vez). Pura. */
export function completouSeteDias(s: Sequencia): boolean {
  return s.hojeFeito && s.seguidos > 0 && s.seguidos % 7 === 0;
}

export const referenciaDoAviso = (contactId: string): string => `recompensa:aviso:${contactId}`;
export const referenciaDosSeteDias = (contactId: string, hoje: string): string => `recompensa:sete_dias:${contactId}:${hoje}`;
