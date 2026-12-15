/**
 * A FICHA VIVA — uma página por conta e dia: o que roda, quanto gastou e voltou (real × o que a Meta
 * diz), o que mudou e quem mudou, o que o piloto faria e os alertas. É a primeira coisa que o piloto
 * lê; quem opera lê a mesma página na Central. Pura.
 */
import type { AnuncioComparado } from "@/lib/anuncio/comparacao-por-anuncio";

import { somarPorCampanha, type CampanhaDoPiloto, type DecisaoDoPiloto } from "./decisoes";
import { fraseDaLinha, importaParaAFicha, mudancaDeVeiculacao, type LinhaDoTempo } from "./linha-do-tempo";

export const TITULO_DA_FICHA = "Piloto de tráfego";

export interface Ficha {
  dia: string;
  modo: "sombra";
  recente: { from: string; to: string };
  totais: { gastoCents: number; receitaCents: number; retorno: number | null; retornoNaPlataforma: number | null; compradoras: number };
  campanhasAtivas: number;
  campanhasComGasto: number;
  alertas: string[];
  mudancas: string[];
  decisoes: DecisaoDoPiloto[];
}

const ROTULO: Record<DecisaoDoPiloto["acao"], string> = {
  pausar_anuncio: "Pausaria o anúncio",
  trocar_criativo: "Trocaria o criativo de",
  subir_orcamento: "Subiria 20% o orçamento de",
  baixar_orcamento: "Baixaria 20% o orçamento de",
  avisar_campanha_boa_parada: "Campanha boa parada:",
};

const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const vezes = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×`);
const arred = (n: number) => Math.round(n * 100) / 100;

export function montarFicha(e: {
  dia: string;
  fuso: string;
  recente: { from: string; to: string };
  anuncios: readonly AnuncioComparado[];
  campanhas: readonly CampanhaDoPiloto[];
  decisoes: readonly DecisaoDoPiloto[];
  /** As últimas 24 h da linha do tempo, mais nova primeiro. */
  linhaDoTempo: readonly LinhaDoTempo[];
  falhas: readonly string[];
}): { ficha: Ficha; titulo: string; texto: string; severidade: "info" | "warn" | "critical" } {
  let gasto = 0, receita = 0, meta = 0, compradoras = 0;
  for (const a of e.anuncios) {
    gasto += a.recente.gastoCents;
    receita += a.recente.receitaCents;
    meta += (a.recente.retornoNaPlataforma ?? 0) * a.recente.gastoCents;
    compradoras += a.recente.compradores;
  }
  const comGasto = new Set(somarPorCampanha(e.anuncios).keys());
  const campanhasComGasto = e.campanhas.filter((c) => comGasto.has(c.id));
  const ativasComGasto = campanhasComGasto.filter((c) => c.ativa);

  const alertas: string[] = [...e.falhas];
  if (campanhasComGasto.length > 0 && ativasComGasto.length === 0) {
    alertas.push(`Nenhuma das ${campanhasComGasto.length} campanhas que gastaram nos 14 dias está ligada: não entram conversas novas.`);
  }
  for (const l of e.linhaDoTempo) {
    if (mudancaDeVeiculacao(l) === "pausou" && comGasto.has(l.objetoId ?? "")) {
      const c = e.campanhas.find((x) => x.id === l.objetoId);
      if (c && !c.ativa) alertas.push(`${fraseDaLinha(l, e.fuso)} — segue parada.`);
    }
  }
  if (gasto > 0 && meta / gasto > 1.3 * (receita / gasto) && receita > 0) {
    alertas.push(`A Meta diz ${vezes(arred(meta / gasto))} de retorno; o real é ${vezes(arred(receita / gasto))}. Decida pelo real.`);
  }

  const ficha: Ficha = {
    dia: e.dia,
    modo: "sombra",
    recente: e.recente,
    totais: {
      gastoCents: gasto,
      receitaCents: receita,
      retorno: gasto > 0 ? arred(receita / gasto) : null,
      retornoNaPlataforma: gasto > 0 ? arred(meta / gasto) : null,
      compradoras,
    },
    campanhasAtivas: e.campanhas.filter((c) => c.ativa).length,
    campanhasComGasto: campanhasComGasto.length,
    alertas,
    // O que já virou alerta não se repete na lista de mudanças.
    mudancas: e.linhaDoTempo
      .filter(importaParaAFicha)
      .map((l) => fraseDaLinha(l, e.fuso))
      .filter((frase) => !alertas.some((a) => a.startsWith(frase)))
      .slice(0, 12),
    decisoes: [...e.decisoes],
  };

  const [, m, d] = e.dia.split("-");
  const linhas: string[] = [
    `Últimos 14 dias: gastou ${reais(gasto)}, voltaram ${reais(receita)} (${vezes(ficha.totais.retorno)} real; a Meta diz ${vezes(ficha.totais.retornoNaPlataforma)}), ${compradoras} compradoras.`,
    `Campanhas ligadas: ${ativasComGasto.length} de ${campanhasComGasto.length} que gastaram.`,
  ];
  if (alertas.length) linhas.push("", "⚠️ Atenção:", ...alertas.map((a) => `• ${a}`));
  if (ficha.mudancas.length) linhas.push("", "O que mudou nas últimas 24 h:", ...ficha.mudancas.map((x) => `• ${x}`));
  linhas.push("", "O que eu faria (modo sombra — nada foi alterado):");
  if (e.decisoes.length === 0) linhas.push("• Nada: a conta está dentro do esperado.");
  else linhas.push(...e.decisoes.map((x) => `• ${ROTULO[x.acao]} ${x.objetoNome}. ${x.motivo}`));

  const critico = alertas.some((a) => a.startsWith("Nenhuma das"));
  return {
    ficha,
    titulo: `${TITULO_DA_FICHA} — ${d}/${m}`,
    texto: linhas.join("\n"),
    severidade: critico ? "critical" : alertas.length > 0 ? "warn" : "info",
  };
}
