/**
 * A FICHA DA CLIENTE — o contexto lido pelo SENTIDO, não pela palavra.
 *
 * Medido em 03/12/2026: a Roseli falou do trabalho, da compra de uma casa e do companheiro que morreu há 5 meses.
 * Recebeu a Abertura do Coração (amor), dois áudios de "ele voltou para casa", e o tema dela foi lido como Sinastria e
 * Pergunta nova porque "sente falta" casa com a lista de palavras do amor. Em 7 dias, de 118 conversas só de trabalho
 * ou dinheiro, 68 ouviram o trabalho de amor e 35 o certo. A palavra solta não sabe de QUEM ela sente falta.
 *
 * Uma chamada ao modelo barato por turno lê as falas dela e devolve: o assunto, quem é a outra pessoa (viva, ex,
 * falecida), se há luto, o trabalho do catálogo que serve ao assunto e quais depoimentos combinam. O turno usa a ficha
 * para escolher o trabalho, filtrar os áudios e não oferecer "ele volta" a quem perdeu a pessoa. Falha da leitura = o
 * turno segue como antes (a ficha é dica, não condição de atendimento).
 */
import type pg from 'pg';

import type { LlmResolveOverride } from '@/lib/agent-engine/edge/llm/credentials';
import type { ProviderRegistry } from '@/lib/agent-engine/edge/llm/providers';
import { LlmBudgetExceededError, runModelCall, type LlmEdgeConfig } from '@/lib/agent-engine/edge/llm/run-model-call';
import type { Logger } from '@/lib/agent-engine/obs/logger';

export const ASSUNTOS = ['amor', 'trabalho', 'dinheiro', 'casa', 'familia', 'saude', 'luto', 'espiritual', 'outro'] as const;
export type Assunto = (typeof ASSUNTOS)[number];
export const OUTRA_PESSOA = ['viva', 'ex', 'falecida', 'nenhuma'] as const;
export type OutraPessoa = (typeof OUTRA_PESSOA)[number];

export interface FichaDaCliente {
  assunto: Assunto;
  outraPessoa: OutraPessoa;
  luto: boolean;
  /** Um dos trabalhos do catálogo (nome exato), ou null se nenhum serve. */
  trabalho: string | null;
  /** Índices (0-based) dos depoimentos que combinam com ela. Vazio = nenhum serve. */
  depoimentos: number[];
}

/** Quantas falas dela entram na leitura: o bastante para o assunto, pouco para o custo. */
const FALAS = 30;

export function pedidoDaFicha(falas: readonly string[], produtos: readonly string[], depoimentos: readonly string[]): string {
  return [
    'Você lê uma conversa de atendimento esotérico e preenche a FICHA da cliente. Você NÃO responde a ela.',
    '',
    '## O que ela escreveu (da mais antiga para a mais nova)',
    ...falas.map((f) => `- ${f}`),
    '',
    '## Trabalhos do catálogo',
    ...produtos.map((p) => `- ${p}`),
    '',
    '## Depoimentos de clientes (índice: o que contam)',
    ...depoimentos.map((d, i) => `${i}: ${d}`),
    '',
    'Responda SÓ com um JSON, sem texto em volta:',
    `{"assunto": um de ${ASSUNTOS.join('|')}, "outra_pessoa": um de ${OUTRA_PESSOA.join('|')}, "luto": true|false, "trabalho": nome exato de um trabalho do catálogo ou null, "depoimentos": [índices]}`,
    'Regras:',
    '- assunto = o que MAIS pesa para ela agora, pelo sentido (trabalho, emprego, chefe e colegas = trabalho; dívida, contas, comprar casa = dinheiro ou casa).',
    // 19/12/2026: a Carmen (reconciliação) virou "dinheiro → Prosperidade" porque as últimas falas eram só o Pix da entrada.
    '- Pagar o atendimento (Pix, comprovante, extrato, valor, entrada, "vou perder o dinheiro") NÃO é assunto: ignore essas falas e use o que ela trouxe para a leitura.',
    '- outra_pessoa = a pessoa de quem ela fala no amor: viva (estão juntos ou se falam), ex (separaram), falecida (morreu), nenhuma.',
    '- luto = ela perdeu alguém por morte e isso ainda pesa.',
    '- trabalho = o do catálogo que serve ao ASSUNTO dela (amor → o de amor; trabalho, dinheiro ou casa → o de prosperidade ou de caminhos; inveja ou energia pesada → o de limpeza e proteção).',
    '- depoimentos = só os que contam um resultado parecido com o que ELA quer. Para quem está de luto ou com a pessoa falecida, NUNCA um depoimento de alguém que voltou ou procurou. Nenhum serve = [].',
  ].join('\n');
}

/** Lê o JSON do modelo com tolerância; o que não bate com as listas vira o neutro. Pura. */
export function lerFicha(texto: string, produtos: readonly string[], quantosDepoimentos: number): FichaDaCliente | null {
  const inicio = texto.indexOf('{');
  const fim = texto.lastIndexOf('}');
  if (inicio < 0 || fim <= inicio) return null;
  let bruto: Record<string, unknown>;
  try {
    bruto = JSON.parse(texto.slice(inicio, fim + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const assunto = ASSUNTOS.find((a) => a === bruto.assunto) ?? 'outro';
  const outraPessoa = OUTRA_PESSOA.find((o) => o === bruto.outra_pessoa) ?? 'nenhuma';
  const trabalho = typeof bruto.trabalho === 'string' ? (produtos.find((p) => p.toLowerCase() === (bruto.trabalho as string).trim().toLowerCase()) ?? null) : null;
  const depoimentos = Array.isArray(bruto.depoimentos)
    ? [...new Set(bruto.depoimentos.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < quantosDepoimentos))]
    : [];
  return { assunto, outraPessoa, luto: bruto.luto === true || outraPessoa === 'falecida', trabalho, depoimentos };
}

/**
 * A cobrança do tema, conferida pela ficha: leitura do que a outra pessoa sente (a Sinastria) não se vende a quem
 * perdeu essa pessoa. "Sente falta" casa com a lista de palavras do amor; a ficha sabe que ele morreu. Pura.
 */
export function temaQueCabeNaFicha<T extends { report?: { kind?: string } | null }>(tema: T | null, f: FichaDaCliente | null): T | null {
  if (tema === null || f === null) return tema;
  return f.outraPessoa === 'falecida' && tema.report?.kind === 'sinastria' ? null : tema;
}

/** O bloco do turno: o que a ficha manda fazer. Pura. */
export function blocoDaFicha(f: FichaDaCliente | null): string {
  if (f === null) return '';
  const linhas = [
    '',
    '',
    'FICHA DA CLIENTE (lida pelo sentido do que ela escreveu; vale mais que qualquer palavra solta):',
    `- O que mais pesa para ela: ${f.assunto}.`,
  ];
  if (f.trabalho) {
    linhas.push(`- O trabalho que serve ao assunto dela é *${f.trabalho}*. Quando for oferecer o trabalho, ofereça ESTE, com o desejo dela; não ofereça trabalho de outro assunto.`);
  }
  if (f.luto) {
    linhas.push(
      '- ELA ESTÁ DE LUTO' + (f.outraPessoa === 'falecida' ? ': a pessoa que ela ama morreu.' : '.') +
        ' Acolha primeiro. NUNCA fale em a pessoa voltar, procurar, sentir falta dela ou mandar sinal, nem ofereça leitura ou cobrança sobre o que essa pessoa sente. O que se oferece é para ELA: paz, força, caminho, e um amor novo só se ela mesma perguntar.',
    );
  }
  return linhas.join('\n');
}

export async function lerFichaDaCliente(
  db: Pick<pg.Pool, 'query'>,
  cfg: LlmEdgeConfig,
  ids: { tenantId: string; leadId: string | null; jobId?: string },
  args: {
    mensagens: ReadonlyArray<{ direction: string; body?: string | null }>;
    produtos: readonly string[];
    depoimentos: readonly string[];
    model?: string;
    llmOverride?: LlmResolveOverride;
  },
  deps: { registry?: ProviderRegistry; log: Logger },
): Promise<FichaDaCliente | null> {
  const falas = args.mensagens
    .filter((m) => m.direction === 'inbound' && (m.body ?? '').trim() !== '')
    .slice(-FALAS)
    .map((m) => (m.body ?? '').replace(/\s+/g, ' ').slice(0, 400));
  if (falas.length === 0) return null;
  try {
    const call = await runModelCall(
      db as pg.Pool,
      cfg,
      {
        tenantId: ids.tenantId,
        leadId: ids.leadId,
        ...(ids.jobId !== undefined ? { jobId: ids.jobId } : {}),
        purpose: 'ficha_da_cliente',
        ...(args.model !== undefined ? { model: args.model } : {}),
        ...(args.llmOverride !== undefined ? { llmOverride: args.llmOverride } : {}),
        messages: [{ role: 'user', content: pedidoDaFicha(falas, args.produtos, args.depoimentos) }],
      },
      { registry: deps.registry, log: deps.log },
    );
    const ficha = lerFicha(call.result.text, args.produtos, args.depoimentos.length);
    if (ficha === null) deps.log.warn('ficha da cliente: saída do modelo sem JSON legível — turno segue sem ficha');
    return ficha;
  } catch (err) {
    if (err instanceof LlmBudgetExceededError) throw err;
    deps.log.warn('ficha da cliente falhou — turno segue sem ficha', {
      error: (err instanceof Error ? err.message : String(err)).slice(0, 200),
    });
    return null;
  }
}
