/**
 * MONTAR O RELATÓRIO — das linhas cruas da plataforma e do funil do CRM ao conteúdo que o PDF e as
 * planilhas mostram. Puro: recebe o que foi lido, devolve números e frases. Nenhuma frase da leitura
 * afirma o que não está nos números ao lado dela.
 */
import type { FunilDoAnuncio } from "@/lib/anuncio/resultado-por-anuncio";
import type { CriativoDoAnuncio, LinhaDoRelatorioCrua } from "@/lib/plataformas-de-anuncio/meta/insights";

import {
  derivadas,
  impostoCents,
  metricasDaLinha,
  NOME_DO_RESULTADO,
  resultadoPrincipal,
  somar,
  type Derivadas,
  type Metricas,
  type TipoDeResultado,
} from "./metricas";

export interface EntradaDoRelatorio {
  conta: { id: string; nome: string | null; moeda: string; fuso: string | null };
  periodo: { de: string; ate: string };
  impostoPct: number | null;
  /** A conta numa linha só: é dela que sai o alcance verdadeiro do período. */
  total: LinhaDoRelatorioCrua | null;
  campanhas: readonly LinhaDoRelatorioCrua[];
  conjuntos: readonly LinhaDoRelatorioCrua[];
  anuncios: readonly LinhaDoRelatorioCrua[];
  dias: readonly LinhaDoRelatorioCrua[];
  horas: readonly LinhaDoRelatorioCrua[];
  idadeGenero: readonly LinhaDoRelatorioCrua[];
  plataformas: readonly LinhaDoRelatorioCrua[];
  criativos: ReadonlyMap<string, CriativoDoAnuncio>;
  /** `adId → id da peça` (ver `pecas.ts`). Anúncio fora do mapa é peça sozinho. */
  pecaDoAnuncio: ReadonlyMap<string, string>;
  /** `null` = o funil do CRM não foi lido; lista vazia = lido, e ninguém veio de anúncio. */
  funil: readonly FunilDoAnuncio[] | null;
}

export interface LinhaComMetricas {
  id: string;
  nome: string;
  campanha?: string;
  conjunto?: string;
  m: Metricas;
  d: Derivadas;
  /** Fatia do gasto total, em %. */
  fatiaPct: number;
}

export interface Peca extends LinhaComMetricas {
  anuncios: number;
  /** O anúncio de onde vem a imagem e o texto da peça. */
  anuncioDaImagem: string;
  titulo: string | null;
  texto: string | null;
  permalink: string | null;
}

export interface Fatia {
  chave: string;
  m: Metricas;
  custoPorResultadoCents: number | null;
  fatiaPct: number;
}

export interface VendaDoAnuncio {
  anuncio: string | null;
  nome: string;
  leads: number;
  compradores: number;
  receitaCents: number;
  gastoCents: number | null;
  retorno: number | null;
}

export interface Relatorio {
  conta: EntradaDoRelatorio["conta"];
  periodo: EntradaDoRelatorio["periodo"];
  dias: number;
  resultado: TipoDeResultado;
  total: Metricas;
  totalDerivadas: Derivadas;
  impostoPct: number | null;
  impostoCents: number | null;
  investimentoComImpostoCents: number;
  campanhas: LinhaComMetricas[];
  conjuntos: LinhaComMetricas[];
  anuncios: LinhaComMetricas[];
  pecas: Peca[];
  porDia: Fatia[];
  porDiaDaSemana: Fatia[];
  porHora: Fatia[];
  porIdadeGenero: Fatia[];
  porPlataforma: Fatia[];
  vendas: { linhas: VendaDoAnuncio[]; compradores: number; receitaCents: number; leads: number } | null;
  leitura: string[];
}

const DIA_MS = 24 * 60 * 60 * 1000;
export const DIAS_DA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;
const GENERO: Record<string, string> = { female: "mulheres", male: "homens", unknown: "gênero não informado," };
const PLATAFORMA: Record<string, string> = {
  unknown: "Não informada",
  instagram: "Instagram",
  facebook: "Facebook",
  messenger: "Messenger",
  audience_network: "Audience Network",
  threads: "Threads",
  whatsapp: "WhatsApp",
};

const pct = (parte: number, todo: number): number => (todo > 0 ? (parte / todo) * 100 : 0);

/** "25-34" + "female" → "mulheres de 25 a 34 anos"; "65+" → "65 anos ou mais". */
export function publico(idade: string | undefined, genero: string | undefined): string {
  const quem = GENERO[genero ?? "unknown"] ?? genero ?? GENERO.unknown!;
  if (!idade || idade === "Unknown") return `${quem.replace(/,$/, "")}, idade não informada`;
  const faixa = idade.endsWith("+") ? `${idade.slice(0, -1)} anos ou mais` : `${idade.replace("-", " a ")} anos`;
  // "gênero não informado, 45 a 54 anos" — sem o "de" que só cabe depois de mulheres/homens.
  return quem.endsWith(",") ? `${quem} ${faixa}` : `${quem} de ${faixa}`;
}

function comMetricas(id: string, nome: string, m: Metricas, resultado: TipoDeResultado, gastoTotal: number): LinhaComMetricas {
  return { id, nome, m, d: derivadas(m, resultado), fatiaPct: pct(m.gastoCents, gastoTotal) };
}

function fatias(
  linhas: readonly { chave: string; m: Metricas }[],
  resultado: TipoDeResultado,
  gastoTotal: number,
): Fatia[] {
  const porChave = new Map<string, Metricas[]>();
  for (const l of linhas) porChave.set(l.chave, [...(porChave.get(l.chave) ?? []), l.m]);
  return [...porChave.entries()].map(([chave, ms]) => {
    const m = somar(ms);
    return { chave, m, custoPorResultadoCents: m[resultado] > 0 ? Math.round(m.gastoCents / m[resultado]) : null, fatiaPct: pct(m.gastoCents, gastoTotal) };
  });
}

/** A moeda como o relatório escreve: "R$ 1.234,56". */
export function dinheiro(cents: number | null, moeda: string): string {
  if (cents === null) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: moeda }).format(cents / 100);
}

export function inteiro(n: number | null): string {
  return n === null ? "—" : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(n);
}

export function decimal(n: number | null, casas = 2): string {
  return n === null ? "—" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(n);
}

export function montarRelatorio(e: EntradaDoRelatorio): Relatorio {
  const dias = Math.round((Date.parse(`${e.periodo.ate}T00:00:00Z`) - Date.parse(`${e.periodo.de}T00:00:00Z`)) / DIA_MS) + 1;

  const mCampanhas = e.campanhas.map((l) => ({ l, m: metricasDaLinha(l) }));
  // A linha da conta é a fonte do total (traz o alcance de verdade). Sem ela — a planilha simples não a
  // lê —, a soma do primeiro recorte que veio: qualquer um deles cobre a conta inteira.
  const recorte = [e.campanhas, e.conjuntos, e.anuncios, e.dias, e.idadeGenero].find((xs) => xs.length > 0) ?? [];
  const total = e.total ? metricasDaLinha(e.total) : somar(recorte.map(metricasDaLinha));
  const resultado = resultadoPrincipal(total);
  const gasto = total.gastoCents;
  const ordenar = <T extends { m: Metricas }>(xs: T[]): T[] => xs.sort((a, b) => b.m.gastoCents - a.m.gastoCents);

  const campanhas = ordenar(
    mCampanhas.map(({ l, m }) => comMetricas(l.campaign_id ?? "", l.campaign_name ?? "(sem nome)", m, resultado, gasto)),
  );
  const conjuntos = ordenar(
    e.conjuntos.map((l) => ({
      ...comMetricas(l.adset_id ?? "", l.adset_name ?? "(sem nome)", metricasDaLinha(l), resultado, gasto),
      campanha: l.campaign_name ?? "",
    })),
  );
  const anuncios = ordenar(
    e.anuncios.map((l) => ({
      ...comMetricas(l.ad_id ?? "", l.ad_name ?? "(sem nome)", metricasDaLinha(l), resultado, gasto),
      campanha: l.campaign_name ?? "",
      conjunto: l.adset_name ?? "",
    })),
  );

  // Peças: soma dos anúncios do mesmo grupo. O nome da peça é o do anúncio que mais gastou nela.
  const grupos = new Map<string, LinhaComMetricas[]>();
  for (const a of anuncios) {
    const peca = e.pecaDoAnuncio.get(a.id) ?? a.id;
    grupos.set(peca, [...(grupos.get(peca) ?? []), a]);
  }
  const pecas: Peca[] = ordenar(
    [...grupos.entries()].map(([id, membros]) => {
      const principal = membros[0]!; // `anuncios` já vem do maior gasto para o menor
      const comImagem = membros.find((a) => e.criativos.get(a.id)?.miniatura || e.criativos.get(a.id)?.imagem) ?? principal;
      const criativo = e.criativos.get(comImagem.id);
      const m = somar(membros.map((a) => a.m));
      return {
        ...comMetricas(id, principal.nome, m, resultado, gasto),
        anuncios: membros.length,
        anuncioDaImagem: comImagem.id,
        titulo: criativo?.titulo ?? null,
        texto: criativo?.texto ?? null,
        permalink: criativo?.permalink ?? null,
      };
    }),
  );

  const porDia = fatias(e.dias.map((l) => ({ chave: l.date_start ?? "", m: metricasDaLinha(l) })), resultado, gasto).sort((a, b) =>
    a.chave.localeCompare(b.chave),
  );
  const porDiaDaSemana = fatias(
    porDia.map((d) => ({ chave: String(new Date(`${d.chave}T00:00:00Z`).getUTCDay()), m: d.m })),
    resultado,
    gasto,
  )
    .sort((a, b) => Number(a.chave) - Number(b.chave))
    .map((f) => ({ ...f, chave: DIAS_DA_SEMANA[Number(f.chave)] ?? f.chave }));
  const porHora = fatias(
    e.horas.map((l) => ({ chave: String(Number((l.hourly_stats_aggregated_by_advertiser_time_zone ?? "").slice(0, 2))), m: metricasDaLinha(l) })),
    resultado,
    gasto,
  ).sort((a, b) => Number(a.chave) - Number(b.chave));
  const porIdadeGenero = fatias(
    e.idadeGenero.map((l) => ({ chave: publico(l.age, l.gender), m: metricasDaLinha(l) })),
    resultado,
    gasto,
  ).sort((a, b) => b.m.gastoCents - a.m.gastoCents);
  const porPlataforma = fatias(
    e.plataformas.map((l) => ({ chave: PLATAFORMA[(l.publisher_platform ?? "").toLowerCase()] ?? l.publisher_platform ?? "?", m: metricasDaLinha(l) })),
    resultado,
    gasto,
  ).sort((a, b) => b.m.gastoCents - a.m.gastoCents);

  const vendas = montarVendas(e.funil, anuncios);
  const imposto = impostoCents(gasto, e.impostoPct);

  const base = {
    conta: e.conta,
    periodo: e.periodo,
    dias,
    resultado,
    total,
    totalDerivadas: derivadas(total, resultado),
    impostoPct: e.impostoPct,
    impostoCents: imposto,
    investimentoComImpostoCents: gasto + (imposto ?? 0),
    campanhas,
    conjuntos,
    anuncios,
    pecas,
    porDia,
    porDiaDaSemana,
    porHora,
    porIdadeGenero,
    porPlataforma,
    vendas,
  };
  return { ...base, leitura: lerORelatorio(base) };
}

function montarVendas(funil: readonly FunilDoAnuncio[] | null, anuncios: readonly LinhaComMetricas[]): Relatorio["vendas"] {
  if (funil === null) return null;
  const doAnuncio = new Map(anuncios.map((a) => [a.id, a]));
  // Só o que veio de anúncio DESTA conta, mais a linha de quem chegou sem anúncio identificado.
  const linhas: VendaDoAnuncio[] = funil
    .filter((f) => f.anuncio === null || doAnuncio.has(f.anuncio))
    .map((f) => {
      const a = f.anuncio ? doAnuncio.get(f.anuncio) : undefined;
      const gastoCents = a ? a.m.gastoCents : null;
      const receitaCents = Number(f.receita_cents) || 0;
      return {
        anuncio: f.anuncio,
        nome: a?.nome ?? f.titulo ?? (f.anuncio ? f.anuncio : "Sem anúncio identificado"),
        leads: Number(f.leads) || 0,
        compradores: Number(f.compradores) || 0,
        receitaCents,
        gastoCents,
        retorno: gastoCents && gastoCents > 0 ? receitaCents / gastoCents : null,
      };
    })
    .sort((a, b) => b.receitaCents - a.receitaCents || b.leads - a.leads);
  const daConta = linhas.filter((l) => l.anuncio !== null);
  return {
    linhas,
    compradores: daConta.reduce((s, l) => s + l.compradores, 0),
    receitaCents: daConta.reduce((s, l) => s + l.receitaCents, 0),
    leads: daConta.reduce((s, l) => s + l.leads, 0),
  };
}

/**
 * A LEITURA: frases curtas, cada uma com o número que a sustenta. Só sai frase quando há dado
 * suficiente para ela — relatório de conta pequena tem leitura curta, e isso é honesto.
 */
export function lerORelatorio(r: Omit<Relatorio, "leitura">): string[] {
  const frases: string[] = [];
  const nome = NOME_DO_RESULTADO[r.resultado];
  const $ = (c: number | null) => dinheiro(c, r.conta.moeda);
  const qtd = r.total[r.resultado];

  if (r.total.gastoCents === 0) return ["A conta não teve veiculação no período: não há gasto nem resultado para ler."];

  frases.push(
    `Investimento de ${$(r.total.gastoCents)} em ${r.dias} ${r.dias === 1 ? "dia" : "dias"}` +
      (r.impostoCents !== null ? `, ${$(r.investimentoComImpostoCents)} com o imposto de ${decimal(r.impostoPct, 2)}%` : "") +
      `, média de ${$(Math.round(r.total.gastoCents / Math.max(1, r.dias)))} por dia.`,
  );
  frases.push(
    qtd > 0
      ? `O resultado principal foi ${nome.varios}: ${inteiro(qtd)}, a ${$(r.totalDerivadas.custoPorResultadoCents)} cada.`
      : `Nenhum resultado de ${nome.varios} no período.`,
  );

  const comResultado = <T extends LinhaComMetricas>(xs: T[]) => xs.filter((x) => x.m[r.resultado] >= 2 && x.d.custoPorResultadoCents !== null);
  const campanhasBoas = comResultado(r.campanhas).sort((a, b) => a.d.custoPorResultadoCents! - b.d.custoPorResultadoCents!);
  if (campanhasBoas.length >= 2) {
    const melhor = campanhasBoas[0]!;
    frases.push(`A campanha mais eficiente foi "${melhor.nome}": ${inteiro(melhor.m[r.resultado])} ${nome.varios} a ${$(melhor.d.custoPorResultadoCents)} cada.`);
  }

  const pecasBoas = comResultado(r.pecas).sort((a, b) => b.m[r.resultado] - a.m[r.resultado]);
  if (pecasBoas.length > 0 && r.pecas.length > 1) {
    const campea = pecasBoas[0]!;
    frases.push(
      `A peça que mais trouxe ${nome.varios} foi "${campea.nome}" (${inteiro(campea.m[r.resultado])}, ${decimal(pct(campea.m[r.resultado], qtd), 0)}% do total)` +
        (campea.anuncios > 1 ? `, somando ${campea.anuncios} anúncios que usam a mesma peça.` : "."),
    );
  }
  const semResultado = r.pecas.filter((p) => p.m[r.resultado] === 0 && p.fatiaPct >= 10);
  for (const p of semResultado.slice(0, 2)) {
    frases.push(`"${p.nome}" levou ${decimal(p.fatiaPct, 0)}% da verba (${$(p.m.gastoCents)}) sem nenhum resultado de ${nome.varios}: vale rever ou pausar.`);
  }

  const semanaComResultado = r.porDiaDaSemana.filter((f) => f.m[r.resultado] > 0 && f.custoPorResultadoCents !== null);
  if (r.dias >= 14 && semanaComResultado.length >= 3) {
    const melhor = [...semanaComResultado].sort((a, b) => a.custoPorResultadoCents! - b.custoPorResultadoCents!)[0]!;
    frases.push(`O dia da semana mais barato por ${nome.um} foi ${melhor.chave}: ${$(melhor.custoPorResultadoCents)}.`);
  }
  const horasComResultado = r.porHora.filter((f) => f.m[r.resultado] > 0);
  if (horasComResultado.length >= 4) {
    const pico = [...horasComResultado].sort((a, b) => b.m[r.resultado] - a.m[r.resultado])[0]!;
    frases.push(`O horário que mais trouxe ${nome.varios} foi das ${pico.chave}h às ${pico.chave}h59 (${inteiro(pico.m[r.resultado])}), no fuso da conta.`);
  }

  const publicoComResultado = r.porIdadeGenero.filter((f) => f.m[r.resultado] >= 2);
  if (publicoComResultado.length >= 2) {
    const maior = [...publicoComResultado].sort((a, b) => b.m[r.resultado] - a.m[r.resultado])[0]!;
    frases.push(`O público que mais respondeu foi ${maior.chave}: ${inteiro(maior.m[r.resultado])} ${nome.varios}, ${decimal(pct(maior.m[r.resultado], qtd), 0)}% do total.`);
  }
  if (r.porPlataforma.length >= 2) {
    const p = r.porPlataforma[0]!;
    frases.push(`${p.chave} ficou com ${decimal(p.fatiaPct, 0)}% da verba.`);
  }

  if (r.totalDerivadas.frequencia !== null && r.totalDerivadas.frequencia >= 3) {
    frases.push(`Frequência média de ${decimal(r.totalDerivadas.frequencia, 1)}: a mesma pessoa viu os anúncios ${decimal(r.totalDerivadas.frequencia, 1)} vezes. Acima de 3, peças novas costumam baixar o custo.`);
  }

  // Tendência: a segunda metade do período contra a primeira, só com dias suficientes dos dois lados.
  if (r.porDia.length >= 8) {
    const meio = Math.floor(r.porDia.length / 2);
    const custo = (xs: Fatia[]) => {
      const m = somar(xs.map((x) => x.m));
      return m[r.resultado] > 0 ? m.gastoCents / m[r.resultado] : null;
    };
    const antes = custo(r.porDia.slice(0, meio));
    const depois = custo(r.porDia.slice(meio));
    if (antes && depois) {
      const variacao = ((depois - antes) / antes) * 100;
      if (Math.abs(variacao) >= 15) {
        frases.push(
          `O custo por ${nome.um} ${variacao < 0 ? "caiu" : "subiu"} ${decimal(Math.abs(variacao), 0)}% da primeira para a segunda metade do período (${$(Math.round(antes))} → ${$(Math.round(depois))}).`,
        );
      }
    }
  }

  if (r.vendas && r.vendas.leads > 0) {
    const retorno = r.total.gastoCents > 0 ? r.vendas.receitaCents / r.total.gastoCents : null;
    frases.push(
      `No atendimento, ${inteiro(r.vendas.leads)} contatos vieram destes anúncios e ${inteiro(r.vendas.compradores)} compraram` +
        (r.vendas.receitaCents > 0 ? `, ${$(r.vendas.receitaCents)} em vendas registradas (retorno de ${decimal(retorno, 2)}× o investimento).` : "."),
    );
  }
  return frases;
}

