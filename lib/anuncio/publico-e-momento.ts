/**
 * PÚBLICO E MOMENTO — quem compra e quando, com o que a plataforma cobrou ao lado.
 *
 * Dois lados que só juntos respondem "para quem e em que hora vale a pena anunciar":
 *  - a plataforma (`lerQuebraDaConta`): gasto, conversas e compras que ELA atribuiu, por idade e hora;
 *  - o banco (`fn_publico_e_momento`, migration 0980): quem entrou pelo anúncio, quem pagou em 48 h e
 *    quanto rendeu em 7 dias, por hora, dia da semana e dia do mês; e a idade de quem pagou.
 *
 * Regras que a tela herda daqui:
 *  - receita por lead e retorno só aparecem com amostra mínima (`LEADS_MINIMOS`); abaixo, `null`, e a
 *    tela escreve "pouco dado" — um 9× de 3 leads é sorte, não decisão;
 *  - a idade é de quem pagou E tem data de nascimento: a cobertura vai junto, sempre;
 *  - o retorno por hora é ESTIMADO (receita pela hora em que o lead entrou ÷ gasto naquela hora).
 *
 * Tudo aqui é puro.
 */

/** Uma linha por hora / dia da semana / dia do mês, como a função do banco devolve. */
export interface LinhaDoMomento {
  leads: number;
  pagaram: number;
  receita_cents: number;
  /** Dias distintos do calendário que caíram nesta linha (só dia da semana e dia do mês). */
  dias?: number;
}

export interface PublicoEMomentoDoBanco {
  por_hora: (LinhaDoMomento & { hora: number })[];
  por_dia_da_semana: (LinhaDoMomento & { dia: number; dias: number })[];
  por_dia_do_mes: (LinhaDoMomento & { dia: number; dias: number })[];
  idade_de_quem_compra: { faixa: string; compradoras: number; receita_cents: number }[];
  compradoras: number;
  compradoras_com_idade: number;
}

export interface QuebraDaPlataforma {
  chave: string;
  gastoCents: number;
  conversas: number;
  compras: number;
}

/** Abaixo disto a taxa da linha é ruído. */
export const LEADS_MINIMOS = 30;

export const FAIXAS_DE_IDADE = ["18-24", "25-34", "35-44", "45-54", "55-64", "65+"] as const;

export interface LinhaDeIdade {
  faixa: string;
  gastoCents: number;
  /** Parte do gasto da conta que foi para esta faixa, 0–100. */
  parteDoGastoPct: number;
  conversas: number;
  comprasNaPlataforma: number;
  compradoras: number;
  receitaCents: number;
  /** Parte da receita (de quem tem idade conhecida) que veio desta faixa, 0–100. */
  parteDaReceitaPct: number;
  ticketCents: number | null;
}

export interface BlocoDoMomento {
  /** Chave estável para a tela traduzir: "0-5", "seg", "1-5"… */
  rotulo: string;
  leads: number;
  pagaram: number;
  receitaCents: number;
  conversaoPct: number | null;
  receitaPorLeadCents: number | null;
  /** Média por dia de calendário (dia da semana / dia do mês). */
  receitaPorDiaCents?: number | null;
  /** Só na hora: gasto da plataforma e retorno estimado. */
  gastoCents?: number;
  retorno?: number | null;
}

export type Achado =
  | { tipo: "idade_fora_do_gasto"; faixas: string; parteDaReceitaPct: number; parteDoGastoPct: number }
  | { tipo: "melhor_hora"; rotulo: string; receitaPorLeadCents: number; vezesAPior: number }
  | { tipo: "virada_do_mes"; vezes: number }
  | { tipo: "melhor_dia_da_semana"; dia: string; receitaPorLeadCents: number }
  | { tipo: "idade_desconhecida"; cobertura: number };

export interface PublicoEMomento {
  idade: LinhaDeIdade[];
  compradoras: number;
  compradorasComIdade: number;
  porHora: BlocoDoMomento[];
  porDiaDaSemana: BlocoDoMomento[];
  porDiaDoMes: BlocoDoMomento[];
  achados: Achado[];
}

const BLOCOS_DE_HORA: [string, number, number][] = [
  ["0-5", 0, 5], ["6-9", 6, 9], ["10-13", 10, 13], ["14-17", 14, 17], ["18-21", 18, 21], ["22-23", 22, 23],
];
const BLOCOS_DO_MES: [string, number, number][] = [
  ["1-5", 1, 5], ["6-10", 6, 10], ["11-15", 11, 15], ["16-20", 16, 20], ["21-25", 21, 25], ["26-31", 26, 31],
];
/** ISO: 1 = segunda … 7 = domingo. */
export const DIAS_DA_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const;

const pct = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 1000) / 10 : 0);

function somar<T extends LinhaDoMomento>(linhas: T[]): LinhaDoMomento & { dias: number } {
  return linhas.reduce(
    (a, l) => ({ leads: a.leads + l.leads, pagaram: a.pagaram + l.pagaram, receita_cents: a.receita_cents + l.receita_cents, dias: a.dias + (l.dias ?? 0) }),
    { leads: 0, pagaram: 0, receita_cents: 0, dias: 0 },
  );
}

function bloco(rotulo: string, s: LinhaDoMomento & { dias: number }, comDias: boolean): BlocoDoMomento {
  const amostra = s.leads >= LEADS_MINIMOS;
  return {
    rotulo,
    leads: s.leads,
    pagaram: s.pagaram,
    receitaCents: s.receita_cents,
    conversaoPct: amostra ? pct(s.pagaram, s.leads) : null,
    receitaPorLeadCents: amostra ? Math.round(s.receita_cents / s.leads) : null,
    ...(comDias ? { receitaPorDiaCents: s.dias > 0 ? Math.round(s.receita_cents / s.dias) : null } : {}),
  };
}

export function montarPublicoEMomento(entrada: {
  banco: PublicoEMomentoDoBanco;
  idadeNaPlataforma: QuebraDaPlataforma[];
  horaNaPlataforma: QuebraDaPlataforma[];
}): PublicoEMomento {
  const { banco } = entrada;

  // ── Idade ──
  const gastoTotal = entrada.idadeNaPlataforma.reduce((s, l) => s + l.gastoCents, 0);
  const receitaComIdade = banco.idade_de_quem_compra.reduce((s, l) => s + l.receita_cents, 0);
  const idade: LinhaDeIdade[] = FAIXAS_DE_IDADE.map((faixa) => {
    const p = entrada.idadeNaPlataforma.find((l) => l.chave === faixa);
    const b = banco.idade_de_quem_compra.find((l) => l.faixa === faixa);
    const compradoras = b?.compradoras ?? 0;
    const receitaCents = b?.receita_cents ?? 0;
    return {
      faixa,
      gastoCents: p?.gastoCents ?? 0,
      parteDoGastoPct: pct(p?.gastoCents ?? 0, gastoTotal),
      conversas: p?.conversas ?? 0,
      comprasNaPlataforma: p?.compras ?? 0,
      compradoras,
      receitaCents,
      parteDaReceitaPct: pct(receitaCents, receitaComIdade),
      ticketCents: compradoras > 0 ? Math.round(receitaCents / compradoras) : null,
    };
  });

  // ── Hora ──
  const porHora = BLOCOS_DE_HORA.map(([rotulo, de, ate]) => {
    const s = somar(banco.por_hora.filter((l) => l.hora >= de && l.hora <= ate));
    const gastoCents = entrada.horaNaPlataforma
      .filter((l) => Number(l.chave) >= de && Number(l.chave) <= ate)
      .reduce((a, l) => a + l.gastoCents, 0);
    const b = bloco(rotulo, s, false);
    return { ...b, gastoCents, retorno: b.receitaPorLeadCents !== null && gastoCents > 0 ? Math.round((s.receita_cents / gastoCents) * 100) / 100 : null };
  });

  const porDiaDaSemana = DIAS_DA_SEMANA.map((rotulo, i) => bloco(rotulo, somar(banco.por_dia_da_semana.filter((l) => l.dia === i + 1)), true));
  const porDiaDoMes = BLOCOS_DO_MES.map(([rotulo, de, ate]) => bloco(rotulo, somar(banco.por_dia_do_mes.filter((l) => l.dia >= de && l.dia <= ate)), true));

  return {
    idade,
    compradoras: banco.compradoras,
    compradorasComIdade: banco.compradoras_com_idade,
    porHora,
    porDiaDaSemana,
    porDiaDoMes,
    achados: achar({ idade, porHora, porDiaDaSemana, porDiaDoMes, compradoras: banco.compradoras, comIdade: banco.compradoras_com_idade }),
  };
}

/** As frases que decidem: só saem com amostra; nenhuma é palpite. */
function achar(x: {
  idade: LinhaDeIdade[];
  porHora: BlocoDoMomento[];
  porDiaDaSemana: BlocoDoMomento[];
  porDiaDoMes: BlocoDoMomento[];
  compradoras: number;
  comIdade: number;
}): Achado[] {
  const achados: Achado[] = [];

  // A idade só fala com pelo menos 20 compradoras de idade conhecida.
  if (x.comIdade >= 20) {
    const maduras = x.idade.filter((l) => ["45-54", "55-64", "65+"].includes(l.faixa));
    const receita = maduras.reduce((s, l) => s + l.parteDaReceitaPct, 0);
    const gasto = maduras.reduce((s, l) => s + l.parteDoGastoPct, 0);
    if (receita - gasto >= 15) {
      achados.push({ tipo: "idade_fora_do_gasto", faixas: "45+", parteDaReceitaPct: Math.round(receita), parteDoGastoPct: Math.round(gasto) });
    }
  }
  if (x.compradoras >= 20 && x.comIdade / x.compradoras < 0.5) {
    achados.push({ tipo: "idade_desconhecida", cobertura: Math.round((x.comIdade / x.compradoras) * 100) });
  }

  const horas = x.porHora.filter((b) => b.receitaPorLeadCents !== null) as (BlocoDoMomento & { receitaPorLeadCents: number })[];
  if (horas.length >= 3) {
    const ord = [...horas].sort((a, b) => b.receitaPorLeadCents - a.receitaPorLeadCents);
    const melhor = ord[0]!;
    const pior = ord[ord.length - 1]!;
    if (pior.receitaPorLeadCents > 0 && melhor.receitaPorLeadCents / pior.receitaPorLeadCents >= 1.3) {
      achados.push({ tipo: "melhor_hora", rotulo: melhor.rotulo, receitaPorLeadCents: melhor.receitaPorLeadCents, vezesAPior: Math.round((melhor.receitaPorLeadCents / pior.receitaPorLeadCents) * 10) / 10 });
    }
  }

  // Virada (26–31 e 1–10) contra o meio (11–20), em receita por lead.
  const porLead = (rotulos: string[]) => {
    const bs = x.porDiaDoMes.filter((b) => rotulos.includes(b.rotulo));
    const leads = bs.reduce((s, b) => s + b.leads, 0);
    return leads >= LEADS_MINIMOS * 2 ? bs.reduce((s, b) => s + b.receitaCents, 0) / leads : null;
  };
  const virada = porLead(["26-31", "1-5", "6-10"]);
  const meio = porLead(["11-15", "16-20"]);
  if (virada !== null && meio !== null && meio > 0 && virada / meio >= 1.3) {
    achados.push({ tipo: "virada_do_mes", vezes: Math.round((virada / meio) * 10) / 10 });
  }

  const dias = x.porDiaDaSemana.filter((b) => b.receitaPorLeadCents !== null) as (BlocoDoMomento & { receitaPorLeadCents: number })[];
  if (dias.length >= 5) {
    const melhor = [...dias].sort((a, b) => b.receitaPorLeadCents - a.receitaPorLeadCents)[0]!;
    achados.push({ tipo: "melhor_dia_da_semana", dia: melhor.rotulo, receitaPorLeadCents: melhor.receitaPorLeadCents });
  }

  return achados;
}
