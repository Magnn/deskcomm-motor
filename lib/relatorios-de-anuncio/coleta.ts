/**
 * COLETA — o que o relatório lê da plataforma e do banco, e só o que a saída pedida precisa.
 *
 * O relatório completo faz 8 leituras na Graph (conta, total, campanhas, conjuntos, anúncios, dias,
 * hora, idade e gênero, plataforma, criativos) mais o download das miniaturas; uma planilha simples
 * faz uma ou duas. A cota da plataforma é justa, e é por isso que cada planilha declara o que lê
 * (`LEITURAS_DA_PLANILHA`) em vez de reaproveitar a coleta inteira.
 *
 * Falha de uma leitura de ENFEITE (quebras, criativos, imagens, funil) vira ausência daquela seção;
 * falha da leitura PRINCIPAL da saída derruba a geração com o motivo da plataforma.
 */
import type { FunilDoAnuncio } from "@/lib/anuncio/resultado-por-anuncio";
import {
  lerCriativosDosAnuncios,
  lerDadosDaConta,
  lerInsightsDoRelatorio,
  type CriativoDoAnuncio,
  type LinhaDoRelatorioCrua,
} from "@/lib/plataformas-de-anuncio/meta/insights";
import type { FalhaDeLeitura } from "@/lib/plataformas-de-anuncio/types";
import type { createAdminClient } from "@/lib/supabase/admin";

import type { EntradaDoRelatorio } from "./montar";
import { agruparEmPecas, baixarImagens, type ImagemLida } from "./pecas";
import { LEITURAS_DA_PLANILHA, type TipoDePlanilha } from "./planilhas";

type Leitura = "total" | "campanhas" | "conjuntos" | "anuncios" | "dias" | "horas" | "idadeGenero" | "plataformas" | "criativos" | "funil";

export const LEITURAS_DO_COMPLETO: readonly Leitura[] = [
  "total", "campanhas", "conjuntos", "anuncios", "dias", "horas", "idadeGenero", "plataformas", "criativos", "funil",
];

export function leiturasDaSaida(saida: "completo" | TipoDePlanilha): readonly Leitura[] {
  return saida === "completo" ? LEITURAS_DO_COMPLETO : LEITURAS_DA_PLANILHA[saida];
}

/** A leitura que, se falhar, não deixa a saída existir. */
const PRINCIPAL: Record<"completo" | TipoDePlanilha, Leitura> = {
  completo: "campanhas",
  campanhas: "campanhas",
  conjuntos: "conjuntos",
  anuncios: "anuncios",
  pecas: "anuncios",
  dias: "dias",
  publico: "idadeGenero",
  vendas: "anuncios",
};

export type ResultadoDaColeta =
  | { ok: true; entrada: EntradaDoRelatorio; imagens: Map<string, ImagemLida>; ausentes: Leitura[] }
  | { ok: false; falha: FalhaDeLeitura; detalhe?: string };

const DIA_MS = 24 * 60 * 60 * 1000;

export async function coletar(p: {
  admin: ReturnType<typeof createAdminClient>;
  organizationId: string;
  token: string;
  contaId: string;
  de: string;
  ate: string;
  impostoPct: number | null;
  saida: "completo" | TipoDePlanilha;
}): Promise<ResultadoDaColeta> {
  const quer = new Set(leiturasDaSaida(p.saida));
  const ausentes: Leitura[] = [];
  const nada = Promise.resolve({ ok: true as const, dados: [] as LinhaDoRelatorioCrua[] });
  const ler = (l: Leitura, nivel: Parameters<typeof lerInsightsDoRelatorio>[4], quebra?: Parameters<typeof lerInsightsDoRelatorio>[5]) =>
    quer.has(l) ? lerInsightsDoRelatorio(p.token, p.contaId, p.de, p.ate, nivel, quebra) : nada;

  // Em série e não em paralelo: oito leituras simultâneas na mesma conta são o que provoca o
  // "too many calls to this ad-account" (medido em 14/12/2026).
  const conta = await lerDadosDaConta(p.token, p.contaId);
  const lidas: Partial<Record<Leitura, LinhaDoRelatorioCrua[]>> = {};
  const pedidos: [Leitura, () => ReturnType<typeof ler>][] = [
    ["total", () => ler("total", "account")],
    ["campanhas", () => ler("campanhas", "campaign")],
    ["conjuntos", () => ler("conjuntos", "adset")],
    ["anuncios", () => ler("anuncios", "ad")],
    ["dias", () => ler("dias", "account", "dia")],
    ["horas", () => ler("horas", "account", "hora")],
    ["idadeGenero", () => ler("idadeGenero", "account", "idade_genero")],
    ["plataformas", () => ler("plataformas", "account", "plataforma")],
  ];
  for (const [nome, pedir] of pedidos) {
    if (!quer.has(nome)) continue;
    const r = await pedir();
    if (r.ok) {
      lidas[nome] = r.dados;
      continue;
    }
    if (nome === PRINCIPAL[p.saida]) return { ok: false, falha: r.falha, detalhe: r.detalhe };
    // Cota estourada não melhora na leitura seguinte: o resto sai sem as seções que faltam.
    ausentes.push(nome);
    if (r.falha === "limite_de_chamadas" || r.falha === "token_invalido") break;
  }

  const anuncios = lidas.anuncios ?? [];
  const idsDosAnuncios = anuncios.map((a) => a.ad_id).filter((id): id is string => Boolean(id));

  let criativos = new Map<string, CriativoDoAnuncio>();
  let imagens = new Map<string, ImagemLida>();
  let pecaDoAnuncio = new Map<string, string>();
  if (quer.has("criativos") && idsDosAnuncios.length > 0) {
    criativos = await lerCriativosDosAnuncios(p.token, p.contaId, idsDosAnuncios);
    if (criativos.size === 0) ausentes.push("criativos");
    const urls = new Map<string, string>();
    for (const id of idsDosAnuncios) {
      const c = criativos.get(id);
      const url = c?.miniatura ?? c?.imagem;
      if (url) urls.set(id, url);
    }
    imagens = await baixarImagens(urls);
    pecaDoAnuncio = agruparEmPecas(
      idsDosAnuncios.map((adId) => ({ adId, criativoId: criativos.get(adId)?.criativoId ?? null, hash: imagens.get(adId)?.hash ?? null })),
    );
  }

  let funil: FunilDoAnuncio[] | null = null;
  if (quer.has("funil")) {
    // O funil recorta por instante; a folga de um dia no fim cobre qualquer fuso (como em `resumo`).
    const { data, error } = await p.admin.rpc("fn_resultado_por_anuncio", {
      p_org: p.organizationId,
      p_de: new Date(`${p.de}T00:00:00Z`).toISOString(),
      p_ate: new Date(Date.parse(`${p.ate}T00:00:00Z`) + 2 * DIA_MS).toISOString(),
    });
    if (error) ausentes.push("funil");
    else funil = (data ?? []) as unknown as FunilDoAnuncio[];
  }

  return {
    ok: true,
    ausentes,
    imagens,
    entrada: {
      conta: {
        id: p.contaId,
        nome: conta.ok ? conta.dados.nome : null,
        moeda: (conta.ok ? conta.dados.moeda : null) ?? "BRL",
        fuso: conta.ok ? conta.dados.fuso : null,
      },
      periodo: { de: p.de, ate: p.ate },
      impostoPct: p.impostoPct,
      total: lidas.total?.[0] ?? null,
      campanhas: lidas.campanhas ?? [],
      conjuntos: lidas.conjuntos ?? [],
      anuncios,
      dias: lidas.dias ?? [],
      horas: lidas.horas ?? [],
      idadeGenero: lidas.idadeGenero ?? [],
      plataformas: lidas.plataformas ?? [],
      criativos,
      pecaDoAnuncio,
      funil,
    },
  };
}
