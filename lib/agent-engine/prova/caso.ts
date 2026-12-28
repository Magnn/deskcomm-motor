/**
 * A PROVA DA VERSÃO — conversas de prova com o que se espera da resposta, para comparar duas versões de um agente
 * ANTES de publicar (`scripts/prova-da-versao.ts`). Inspirada no `adk eval` do Google: um conjunto fixo de casos,
 * rodado contra cada versão, com regras objetivas, em vez de descobrir a regressão pela venda que caiu.
 *
 * Este arquivo é a parte PURA: o formato do arquivo de casos e a conferência de uma resposta. Quem roda o turno é
 * `rodar.ts`, no modo prévia do motor real (nenhuma mensagem sai, nenhuma escrita acontece).
 *
 * O arquivo de casos é da organização e costuma nascer de conversas reais: mora fora do repositório.
 */
import { z } from "zod";

import { frameMediaBody } from "@/lib/agent-engine/edge/crm/get-lead-context";
import { detectarVazamentoInterno } from "@/lib/agent-engine/guardrails/vazamento-interno";
import { isoLocalComOffset } from "@/lib/tempo/agora";

const regex = z.string().refine((s) => {
  try {
    new RegExp(s, "iu");
    return true;
  } catch {
    return false;
  }
}, "expressão regular inválida");

const esperaSchema = z.object({
  /** Cada expressão tem de aparecer na resposta (sem diferenciar maiúsculas). */
  deve_ter: z.array(regex).default([]),
  /** Nenhuma pode aparecer. */
  nao_deve_ter: z.array(regex).default([]),
  /** Quantos valores em R$ diferentes a resposta pode citar (0 = nenhum preço). */
  max_precos: z.number().int().min(0).optional(),
  ferramentas_exigidas: z.array(z.string()).default([]),
  ferramentas_proibidas: z.array(z.string()).default([]),
  /** O certo é NÃO responder neste turno. */
  calada: z.boolean().default(false),
});

const mensagemSchema = z.object({
  de: z.enum(["cliente", "agente"]),
  texto: z.string().default(""),
  /** Mídia como o motor a vê: o conteúdo é o que a transcrição/visão extraiu. */
  midia: z.object({ tipo: z.enum(["image", "audio", "video", "document"]), conteudo: z.string().min(1) }).optional(),
  /** Quanto tempo antes de agora a mensagem chegou. Sem isso, uma por minuto até agora. */
  minutos_atras: z.number().min(0).optional(),
});

const casoSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]+$/),
  situacao: z.string().min(1),
  contato: z.string().optional(),
  /** Número da pessoa no caso, com DDI ("+351…"): um caso de quem mora fora do Brasil. Sem ele, o cenário é do Brasil. */
  telefone: z.string().regex(/^\+\d{8,15}$/).optional(),
  conversa: z.array(mensagemSchema).min(1),
  espera: esperaSchema,
});

export const arquivoDeCasosSchema = z
  .object({
    /** Valem para todos os casos, somadas às de cada um. */
    regras: esperaSchema.partial().default({}),
    casos: z.array(casoSchema).min(1),
  })
  .refine((a) => new Set(a.casos.map((c) => c.id)).size === a.casos.length, "id de caso repetido");

export type ArquivoDeCasos = z.infer<typeof arquivoDeCasosSchema>;
export type CasoDeProva = z.infer<typeof casoSchema>;
export type MensagemDoCaso = z.infer<typeof mensagemSchema>;

/** O que o turno de prévia produziu, no formato que a conferência lê. */
export interface RespostaDaProva {
  textos: string[];
  ferramentas: string[];
  impedimentos: { code: string; message: string }[];
}

const PRECO = /R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/g;

/** Valores em R$ distintos citados no texto, em centavos. Pura. */
export function precosCitados(texto: string): number[] {
  const vistos = new Set<number>();
  for (const m of texto.matchAll(PRECO)) vistos.add(Number(m[1]!.replaceAll(".", "")) * 100 + Number(m[2] ?? 0));
  return [...vistos];
}

/** As falhas da resposta contra o caso e as regras gerais, em frases curtas. Vazio = passou. Pura. */
export function conferirResposta(caso: CasoDeProva, regras: ArquivoDeCasos["regras"], r: RespostaDaProva): string[] {
  const falhas: string[] = [];
  const e = caso.espera;
  const texto = r.textos.join("\n\n");

  if (e.calada) {
    if (r.textos.length > 0) falhas.push("respondeu quando devia ficar calada");
    return falhas;
  }
  // Veto do portão seguido de reescrita é o turno real funcionando: só reprova quando nada saiu.
  if (r.textos.length === 0) {
    falhas.push(r.impedimentos.length > 0 ? `barrada sem resposta (${[...new Set(r.impedimentos.map((i) => i.code))].join(", ")})` : "não respondeu");
    return falhas;
  }

  for (const p of [...(regras.deve_ter ?? []), ...e.deve_ter]) if (!new RegExp(p, "iu").test(texto)) falhas.push(`faltou: /${p}/`);
  for (const p of [...(regras.nao_deve_ter ?? []), ...e.nao_deve_ter]) {
    const achado = new RegExp(p, "iu").exec(texto);
    if (achado) falhas.push(`disse o proibido: "${achado[0]}"`);
  }
  const teto = e.max_precos ?? regras.max_precos;
  if (teto !== undefined) {
    const precos = precosCitados(texto);
    if (precos.length > teto) falhas.push(`${precos.length} preços citados (máximo ${teto})`);
  }
  for (const f of [...(regras.ferramentas_exigidas ?? []), ...e.ferramentas_exigidas]) if (!r.ferramentas.includes(f)) falhas.push(`não usou ${f}`);
  for (const f of [...(regras.ferramentas_proibidas ?? []), ...e.ferramentas_proibidas]) if (r.ferramentas.includes(f)) falhas.push(`usou ${f}`);
  const vazou = detectarVazamentoInterno(texto);
  if (vazou.achou) falhas.push(`vocabulário interno na fala (${vazou.categorias.join(", ")})`);
  return falhas;
}

export interface TentativaDaProva extends RespostaDaProva {
  falhas: string[];
}

export interface ResultadoDoCaso {
  caso: string;
  situacao: string;
  aprovado: boolean;
  tentativas: TentativaDaProva[];
}

export interface ResultadoDaVersao {
  versao: string;
  numero: number | null;
  aprovados: number;
  total: number;
  casos: ResultadoDoCaso[];
}

/** O histórico do caso no formato do contexto do turno, com hora de parede do fuso da organização. Pura. */
export function mensagensDoCaso(conversa: readonly MensagemDoCaso[], agora: Date, fuso: string) {
  return conversa.map((m, i) => {
    const minutos = m.minutos_atras ?? conversa.length - i;
    const corpo = m.midia ? frameMediaBody(m.midia.tipo, m.texto || null, m.midia.conteudo) : m.texto;
    return {
      direction: m.de === "cliente" ? ("inbound" as const) : ("outbound" as const),
      body: corpo,
      sent_at: isoLocalComOffset(new Date(agora.getTime() - minutos * 60_000), fuso),
    };
  });
}

/** Quem a última versão quebrou (a primeira aprovava) e quem ela consertou. */
export function diferencas(resultados: readonly ResultadoDaVersao[]): { quebrou: string[]; consertou: string[] } {
  const primeira = resultados[0]!;
  const ultima = resultados[resultados.length - 1]!;
  const antes = new Map(primeira.casos.map((c) => [c.caso, c.aprovado]));
  return {
    quebrou: ultima.casos.filter((c) => antes.get(c.caso) === true && !c.aprovado).map((c) => c.caso),
    consertou: ultima.casos.filter((c) => antes.get(c.caso) === false && c.aprovado).map((c) => c.caso),
  };
}
