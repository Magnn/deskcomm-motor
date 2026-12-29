/**
 * A RESPIRAÇÃO DA ESTRELA, a primeira prática da Travessia (28/12/2026): as regras puras, sem tela nem som.
 *
 * Cada soltada de ar desenha meia linha de uma estrela de oito pontas; em 16 respirações ela fecha e pousa num dos 22
 * lugares da mão da cliente. A mão conta os DIAS em que ela praticou e nunca os que faltou: não há sequência a perder.
 *
 * Por que a mão, e não só a respiração: apps só de respiração retêm 0,0% (mediana) no dia 30 (Baumel et al., JMIR 2019).
 * O que fica guardado na ficha está em `estrela-servidor.ts`.
 */
export const PONTAS = 8;
export const RESPIRACOES = 16;
export const LUGARES_DA_MAO = 22;
export const PALAVRAS = ["paz", "coragem", "clareza", "descanso"] as const;
export type Palavra = (typeof PALAVRAS)[number];

export interface MaoDaCliente {
  /** Estrelas acesas na mão de agora (0 a 22; depois da 22ª começa outra mão). */
  n: number;
  palavra: Palavra | null;
  feitaHoje: boolean;
}

/** Quantas estrelas aparecem durante a prática e em que lugar a de hoje pousa. */
export function pousoDeHoje(mao: MaoDaCliente): { acesas: number; lugar: number } {
  if (mao.feitaHoje) return { acesas: mao.n, lugar: mao.n };
  const acesas = mao.n >= LUGARES_DA_MAO ? 0 : mao.n;
  return { acesas, lugar: acesas + 1 };
}

/** A estrela é um traço só: a linha `i` sai da ponta `3i` e pula três. */
export function tracoDe(i: number): [number, number] {
  return [(i * 3) % PONTAS, ((i + 1) * 3) % PONTAS];
}

export interface Pratica {
  feitas: number;
  fase: "puxa" | "solta";
  /** Quanto da fase já passou (0 a 1) e há quantos segundos ela começou. */
  p: number;
  t: number;
  dedo: boolean;
  /** Ela segurou a tela: o ritmo é o do dedo dela, e volta a ser guiado se ela parar. */
  aoVivo: boolean;
  fim: boolean;
}

export function novaPratica(): Pratica {
  return { feitas: 0, fase: "puxa", p: 0, t: 0, dedo: false, aoVivo: false, fim: false };
}

/** Linhas já desenhadas (0 a 8, com fração). */
export function linhasDesenhadas(s: Pratica): number {
  return Math.min(PONTAS, (s.feitas + (!s.fim && s.fase === "solta" ? s.p : 0)) / 2);
}

const PUXA_S = 4;
const SOLTA_S = 6;
/** O ar que ela segura no dedo tem teto, e a espera por ela também: a prática nunca fica presa. */
const TETO_PUXANDO_S = 7;
const TETO_ESPERANDO_S = 9;

/** Anda `dt` segundos. Devolve a fase que começou agora, `"fim"`, ou `null` se nada mudou. */
export function andar(s: Pratica, dt: number): "puxa" | "solta" | "fim" | null {
  if (s.fim) return null;
  s.t += dt;
  s.p = Math.min(1, s.p + dt / (s.fase === "puxa" ? PUXA_S : SOLTA_S));
  if (s.fase === "puxa") {
    const segurando = s.aoVivo && s.dedo && s.t < TETO_PUXANDO_S;
    const soltou = s.aoVivo && !s.dedo && s.p > 0.35;
    if ((s.p < 1 || segurando) && !soltou) return null;
    s.fase = "solta";
    s.p = s.t = 0;
    return "solta";
  }
  if (s.p < 1) return null;
  if (s.aoVivo && !s.dedo) {
    if (s.t < TETO_ESPERANDO_S) return null;
    s.aoVivo = false;
  }
  s.feitas++;
  s.p = s.t = 0;
  if (s.feitas >= RESPIRACOES) {
    s.fim = true;
    return "fim";
  }
  s.fase = "puxa";
  return "puxa";
}

/** Os textos da tela, no idioma dela. A voz e a legenda (`_falas.ts`) são gravadas em português. */
export function textosDaEstrela(t: (texto: string) => string) {
  return {
    sobretitulo: t("Travessia"),
    primeiraNoite: t("Travessia, primeira noite"),
    nome: t("A Respiração da Estrela"),
    chamada: t("Você respira. A luz desenha. São 3 minutos."),
    maoGuardou: t("A sua mão guardou"),
    maoCompleta: t("A sua mão está completa"),
    quantas: t("{n} de {total} estrelas."),
    ultima: t("Sua última palavra foi {palavra}."),
    fone: t("Estou de fone"),
    foneLigado: t("Som para fone ligado"),
    comecar: t("Começar"),
    abrindo: t("Abrindo…"),
    cuidado: t("Se ficar tonta, volte a respirar do seu jeito."),
    voltar: t("Voltar"),
    pausar: t("Pausar"),
    continuar: t("Continuar"),
    parar: t("Parar"),
    puxe: t("Puxe o ar"),
    solte: t("Solte devagar"),
    conta: t("{n} de {total}"),
    segure: t("Se quiser, segure a tela enquanto puxa o ar."),
    qualPalavra: t("Que palavra você leva hoje?"),
    todasNaMao: t("As 22 estrelas estão na sua mão. Que palavra você leva?"),
    guardando: t("Guardando…"),
    guardei: t("{palavra}. Guardei. Da próxima vez, eu lembro."),
    naoGuardei: t("Não consegui guardar agora. Veja a sua internet e tente de novo."),
    deNovo: t("Tentar de novo"),
    voltarArea: t("Voltar para a minha área"),
    podeFechar: t("Pode fechar. A sua estrela já ficou guardada."),
    paz: t("Paz"),
    coragem: t("Coragem"),
    clareza: t("Clareza"),
    descanso: t("Descanso"),
  };
}
export type TextosDaEstrela = ReturnType<typeof textosDaEstrela>;
