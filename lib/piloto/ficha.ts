/**
 * A FICHA VIVA — uma página por conta e dia: o que roda, quanto gastou e voltou (real × o que a Meta
 * diz), o que mudou e quem mudou, o que o piloto faria e os alertas. É a primeira coisa que o piloto
 * lê; quem opera lê a mesma página na Central. Pura.
 */
import type { AnuncioComparado } from "@/lib/anuncio/comparacao-por-anuncio";

import { fraseDoAcerto, type Acerto } from "./avaliacao";
import { somarPorCampanha, type CampanhaDoPiloto, type DecisaoDoPiloto } from "./decisoes";
import { fraseDaLinha, importaParaAFicha, mudancaDeVeiculacao, type LinhaDoTempo } from "./linha-do-tempo";
import { fraseDoTeste, type TesteHistorico } from "./teste-historico";

export const TITULO_DA_FICHA = "Piloto de tráfego";

export interface Ficha {
  dia: string;
  modo: "sombra" | "copiloto";
  recente: { from: string; to: string };
  totais: { gastoCents: number; receitaCents: number; retorno: number | null; retornoNaPlataforma: number | null; compradoras: number };
  campanhasAtivas: number;
  campanhasComGasto: number;
  alertas: string[];
  mudancas: string[];
  decisoes: DecisaoDoPiloto[];
  /** O piloto se conferindo: decisões passadas julgadas pelos 7 dias seguintes. */
  acerto: Acerto | null;
  /** A regra rodada sobre os últimos 60 dias (refeito uma vez por semana). */
  testeHistorico: TesteHistorico | null;
  /** Fase 3: o dia no calendário do dinheiro e a capacidade dos números, e as decisões de verba que eles seguraram. */
  momento?: string | null;
  capacidade?: string | null;
  seguradas?: string[];
  /** O desfecho da carta no WhatsApp da equipe. */
  carta?: "enviado" | "sem_configuracao" | "adiado" | "falhou";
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
  acerto?: Acerto | null;
  testeHistorico?: TesteHistorico | null;
  momento?: string | null;
  capacidade?: string | null;
  seguradas?: readonly string[];
  modo?: "sombra" | "copiloto";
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
    modo: e.modo ?? "sombra",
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
    acerto: e.acerto ?? null,
    testeHistorico: e.testeHistorico ?? null,
    momento: e.momento ?? null,
    capacidade: e.capacidade ?? null,
    seguradas: [...(e.seguradas ?? [])],
  };

  const [, m, d] = e.dia.split("-");
  const linhas: string[] = [
    `Últimos 14 dias: gastou ${reais(gasto)}, voltaram ${reais(receita)} (${vezes(ficha.totais.retorno)} real; a Meta diz ${vezes(ficha.totais.retornoNaPlataforma)}), ${compradoras} compradoras.`,
    `Campanhas ligadas: ${ativasComGasto.length} de ${campanhasComGasto.length} que gastaram.`,
  ];
  if (alertas.length) linhas.push("", "⚠️ Atenção:", ...alertas.map((a) => `• ${a}`));
  if (ficha.mudancas.length) linhas.push("", "O que mudou nas últimas 24 h:", ...ficha.mudancas.map((x) => `• ${x}`));
  const dia = [ficha.momento, ficha.capacidade].filter((x): x is string => Boolean(x));
  if (dia.length) linhas.push("", "O dia e o atendimento:", ...dia.map((x) => `• ${x}`));
  linhas.push("", ficha.modo === "copiloto" ? "O que eu proponho (copiloto — só muda com a sua aprovação na tela do piloto):" : "O que eu faria (modo sombra — nada foi alterado):");
  if (e.decisoes.length === 0) linhas.push("• Nada: a conta está dentro do esperado.");
  else linhas.push(...e.decisoes.map((x) => `• ${ROTULO[x.acao]} ${x.objetoNome}. ${x.motivo}`));
  if (ficha.seguradas?.length) linhas.push(...ficha.seguradas.map((x) => `• ${x}`));

  const conferencia = [ficha.acerto ? fraseDoAcerto(ficha.acerto) : null, ficha.testeHistorico ? fraseDoTeste(ficha.testeHistorico) : null].filter(
    (x): x is string => Boolean(x),
  );
  if (conferencia.length) linhas.push("", "Como o piloto vem se saindo:", ...conferencia.map((x) => `• ${x}`));

  const critico = alertas.some((a) => a.startsWith("Nenhuma das"));
  return {
    ficha,
    titulo: `${TITULO_DA_FICHA} — ${d}/${m}`,
    texto: linhas.join("\n"),
    severidade: critico ? "critical" : alertas.length > 0 ? "warn" : "info",
  };
}

/** A carta no WhatsApp da equipe: o essencial da ficha, curto; o resto está na Central. */
export function textoDaCarta(f: Ficha): string {
  const [, m, d] = f.dia.split("-");
  const linhas = [
    `🧭 Piloto de tráfego — ${d}/${m} (${f.modo === "copiloto" ? "copiloto" : "modo sombra"})`,
    `14 dias: gastou ${reais(f.totais.gastoCents)}, voltaram ${reais(f.totais.receitaCents)} (${vezes(f.totais.retorno)} real; a Meta diz ${vezes(f.totais.retornoNaPlataforma)}).`,
  ];
  if (f.alertas.length) linhas.push("", ...f.alertas.slice(0, 3).map((a) => `⚠️ ${a}`));
  if (f.decisoes.length) {
    linhas.push("", f.modo === "copiloto" ? "O que eu proponho hoje:" : "O que eu faria hoje:", ...f.decisoes.slice(0, 4).map((x) => `• ${ROTULO[x.acao]} ${x.objetoNome}`));
    if (f.decisoes.length > 4) linhas.push(`• e mais ${f.decisoes.length - 4}`);
  }
  if (f.momento) linhas.push("", `📅 ${f.momento}`);
  if (f.seguradas?.length) linhas.push(...f.seguradas.slice(0, 2).map((x) => `✋ ${x}`));
  linhas.push(
    "",
    f.modo === "copiloto"
      ? "Nada muda sem a sua aprovação: aprove ou recuse em Meta Ads › Piloto de tráfego, no painel."
      : "Nada foi alterado na conta. A ficha completa está na Central do painel.",
  );
  return linhas.join("\n");
}
