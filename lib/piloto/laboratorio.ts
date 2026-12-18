/**
 * O LABORATÓRIO DO PILOTO (docs/features/piloto-de-trafego.md, fase 4): quando um anúncio que vendia cansa
 * (decisão `trocar_criativo`), o piloto pede ao Estúdio uma variação nova feita da voz das clientes, a variação
 * vai ao ar ao lado do original (mesma mídia, mesmo conjunto — só o texto muda) e, depois de rodar, é julgada
 * pela receita REAL contra o original na mesma janela. O veredito vira um aprendizado que o Estúdio lê na
 * próxima geração: o laço fecha.
 *
 * Tudo aqui é puro; quem lê a Meta e o banco é o cron `piloto-de-trafego`.
 */
import { RETORNO_FRACO, type Janela } from "@/lib/anuncio/comparacao-por-anuncio";
import { GASTO_MINIMO_PARA_JULGAR_CENTS } from "@/lib/anuncio/resumo-da-conta";

import type { DecisaoDoPiloto } from "./decisoes";

/** `falhou`: a variação não chegou a existir (geração, fiscal da Meta ou a subida recusou). */
export type EstadoDoTeste = "pronto" | "no_ar" | "venceu" | "perdeu" | "empatou" | "sem_dado" | "falhou";
export const ESTADOS_ABERTOS: readonly EstadoDoTeste[] = ["pronto", "no_ar"];

/** Rodar pelo menos uma semana: dia da semana pesa na venda (medido: sábado e o dia do pagamento do INSS). */
export const DIAS_MINIMOS_NO_AR = 7;
/** Passado disto sem gasto suficiente, o teste fecha sem veredito: ninguém deu verba a ele. */
export const DIAS_MAXIMOS_NO_AR = 28;
/** Gerar uma variação custa uma chamada longa de IA: uma por rodada, e a hora seguinte pega a próxima. */
export const TESTES_NOVOS_POR_RODADA = 1;
/** Depois de um teste fechado, o mesmo anúncio só ganha outro passada esta folga. */
const DIAS_DE_FOLGA_POR_ANUNCIO = 14;
const MARGEM = 0.2;

const vezes = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×`);

export interface TesteExistente {
  anuncioOriginalId: string;
  estado: EstadoDoTeste;
  encerradoEm: string | null;
}

/** As decisões `trocar_criativo` que ainda não têm teste aberto nem fechado há pouco. */
export function testesParaAbrir(decisoes: readonly DecisaoDoPiloto[], existentes: readonly TesteExistente[], agora: Date): DecisaoDoPiloto[] {
  const folga = agora.getTime() - DIAS_DE_FOLGA_POR_ANUNCIO * 86_400_000;
  const ocupados = new Set(
    existentes
      .filter((t) => ESTADOS_ABERTOS.includes(t.estado) || (t.encerradoEm !== null && new Date(t.encerradoEm).getTime() >= folga))
      .map((t) => t.anuncioOriginalId),
  );
  return decisoes.filter((d) => d.acao === "trocar_criativo" && d.objetoTipo === "anuncio" && !ocupados.has(d.objetoId)).slice(0, TESTES_NOVOS_POR_RODADA);
}

/** O que a variação precisa saber do anúncio que cansou, para não repetir a mesma ideia. */
export function briefingDaVariacao(original: { nome: string; titulo: string | null; texto: string | null }): string {
  return [
    `Variação nova para substituir um anúncio que vendia e cansou ("${original.nome}").`,
    original.titulo ? `Título do anúncio que cansou: ${original.titulo}` : "",
    original.texto ? `Texto do anúncio que cansou (mesmo produto, mesma oferta, mesmo preço; mude o ângulo e o gancho, não a promessa):\n${original.texto}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 600);
}

/** O que o teste quer provar, gravado antes de rodar: o veredito é contra isto, não contra o que aparecer. */
export function hipoteseDoTeste(e: { angulo: string; original: string; retornoTotal: number | null; retorno14d: number | null }): string {
  return `A variação "${e.angulo}" devolve mais que "${e.original}", que era ${vezes(e.retornoTotal)} no período todo e caiu para ${vezes(e.retorno14d)} nos 14 dias.`;
}

export const REGRA_DE_PARADA =
  `Roda ao lado do original, no mesmo conjunto. Julgada com ${DIAS_MINIMOS_NO_AR} dias no ar e R$ ${GASTO_MINIMO_PARA_JULGAR_CENTS / 100} gastos na variação: ` +
  `vence com ${RETORNO_FRACO.toLocaleString("pt-BR")}× ou mais e 20% acima do original; perde abaixo de 1× ou 20% abaixo do original; ` +
  `sem verba em ${DIAS_MAXIMOS_NO_AR} dias, fecha sem veredito.`;

export interface Veredito {
  estado: "venceu" | "perdeu" | "empatou" | "sem_dado";
  retornoTeste: number | null;
  retornoBase: number | null;
  dias: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Julga a variação contra o original na MESMA janela (do dia em que a variação foi ao ar até ontem). Se o
 * original parou de gastar nessa janela, a base é o retorno dele nos 14 dias da decisão. `null` = ainda cedo.
 */
export function julgarTeste(e: { teste: Pick<Janela, "gastoCents" | "receitaCents">; original: Pick<Janela, "gastoCents" | "receitaCents">; retornoNaDecisao: number | null; dias: number }): Veredito | null {
  const suficiente = e.teste.gastoCents >= GASTO_MINIMO_PARA_JULGAR_CENTS;
  if (!suficiente) return e.dias >= DIAS_MAXIMOS_NO_AR ? { estado: "sem_dado", retornoTeste: null, retornoBase: null, dias: e.dias } : null;
  if (e.dias < DIAS_MINIMOS_NO_AR) return null;

  const rT = r2(e.teste.receitaCents / e.teste.gastoCents);
  const base = e.original.gastoCents >= GASTO_MINIMO_PARA_JULGAR_CENTS ? r2(e.original.receitaCents / e.original.gastoCents) : e.retornoNaDecisao;
  let estado: Veredito["estado"];
  if (base === null || base <= 0) estado = rT >= RETORNO_FRACO ? "venceu" : rT < 1 ? "perdeu" : "empatou";
  else if (rT >= RETORNO_FRACO && rT >= base * (1 + MARGEM)) estado = "venceu";
  else if (rT < 1 || rT < base * (1 - MARGEM)) estado = "perdeu";
  else estado = "empatou";
  return { estado, retornoTeste: rT, retornoBase: base, dias: e.dias };
}

const PALAVRA: Record<Veredito["estado"], string> = { venceu: "VENCEU", perdeu: "PERDEU para", empatou: "EMPATOU com", sem_dado: "ficou sem verba contra" };

/** A frase que entra na biblioteca e que o Estúdio lê na próxima geração. */
export function textoDoAprendizado(e: { angulo: { nome: string; consciencia?: string; gancho?: string; gatilho?: string }; original: string; veredito: Veredito; gastoCents: number }): string {
  const v = e.veredito;
  // O gatilho entra na lição (18/12/2026): a conta aprende QUAL mecanismo vende, não só qual frase.
  const gancho = `${e.angulo.gatilho ? `, gatilho ${e.angulo.gatilho}` : ""}${e.angulo.gancho ? `, gancho "${e.angulo.gancho}"` : ""}`;
  const nivel = e.angulo.consciencia ? ` (${e.angulo.consciencia.replaceAll("_", " ")}${gancho})` : gancho ? ` (${gancho.slice(2)})` : "";
  const reais = (e.gastoCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (v.estado === "sem_dado") return `O ângulo "${e.angulo.nome}"${nivel} ficou ${v.dias} dias sem verba suficiente para julgar contra "${e.original}".`;
  return `O ângulo "${e.angulo.nome}"${nivel} ${PALAVRA[v.estado]} o anúncio "${e.original}": ${vezes(v.retornoTeste)} contra ${vezes(v.retornoBase)} de retorno real em ${v.dias} dias (${reais} gastos na variação).`;
}
