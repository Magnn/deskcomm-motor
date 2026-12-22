/**
 * Roda o arquivo de casos (`caso.ts`) contra uma ou mais versões de um agente, no MODO PRÉVIA do motor real
 * (`runAgentPreview`): o mesmo prompt, os mesmos blocos e o mesmo portão de envio, sem mandar mensagem nem escrever
 * no CRM — ferramenta de escrita vira proposta. Cada caso é um cenário sem contato real (`contactId: null`).
 *
 * O modelo não é determinístico: `vezes` repete cada caso, e um caso só conta como aprovado quando passa em todas.
 */
import { randomUUID } from "node:crypto";
import type pg from "pg";

import { loadAgentVersionConfig } from "../agent/agent-config";
import { fusoDaOrganizacao } from "../agent/fuso-da-org";
import { runAgentPreview, type InboundTurnDeps } from "../agent/inbound-turn";
import { newPreviewResult, scenarioContext } from "../agent/preview";
import {
  conferirResposta,
  mensagensDoCaso,
  type ArquivoDeCasos,
  type CasoDeProva,
  type RespostaDaProva,
  type ResultadoDaVersao,
  type ResultadoDoCaso,
  type TentativaDaProva,
} from "./caso";

async function emLotes<T, R>(itens: readonly T[], paralelo: number, fazer: (item: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = new Array(itens.length);
  let proximo = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(paralelo, itens.length)) }, async () => {
      while (proximo < itens.length) {
        const i = proximo++;
        saida[i] = await fazer(itens[i]!);
      }
    }),
  );
  return saida;
}

export async function rodarProva(
  pool: pg.Pool,
  deps: InboundTurnDeps,
  input: {
    organizationId: string;
    agentId: string;
    versoes: readonly string[];
    arquivo: ArquivoDeCasos;
    vezes?: number;
    paralelo?: number;
    aoTerminarCaso?: (versao: string, r: ResultadoDoCaso) => void;
  },
): Promise<ResultadoDaVersao[]> {
  const vezes = Math.max(1, input.vezes ?? 1);
  const fuso = await fusoDaOrganizacao(pool, input.organizationId);
  const resultados: ResultadoDaVersao[] = [];

  for (const versao of input.versoes) {
    const agent = await loadAgentVersionConfig(pool, input.organizationId, input.agentId, versao);
    if (!agent) throw new Error(`versão ${versao} não encontrada neste agente`);
    const { rows } = await pool.query<{ version_number: number; channel_session_id: string | null }>(
      `select version_number, channel_session_id from ai_agent_versions where id = $1 and organization_id = $2`,
      [versao, input.organizationId],
    );

    const rodarUma = async (caso: CasoDeProva): Promise<TentativaDaProva> => {
      const result = newPreviewResult();
      const agora = deps.clock?.() ?? new Date();
      await runAgentPreview(deps, pool, {
        kind: "sandbox",
        organizationId: input.organizationId,
        runId: randomUUID(),
        agent,
        context: scenarioContext(mensagensDoCaso(caso.conversa, agora, fuso), {
          ...(caso.contato !== undefined ? { name: caso.contato } : {}),
          ...(caso.telefone !== undefined ? { phone: caso.telefone } : {}),
        }),
        contactId: null,
        channelId: rows[0]?.channel_session_id ?? null,
        result,
      });
      const resposta: RespostaDaProva = {
        textos: result.candidates.map((c) => c.body),
        ferramentas: result.proposals.map((p) => p.tool),
        impedimentos: result.impediments,
      };
      return { ...resposta, falhas: conferirResposta(caso, input.arquivo.regras, resposta) };
    };

    const casos = await emLotes(input.arquivo.casos, input.paralelo ?? 3, async (caso) => {
      const tentativas: TentativaDaProva[] = [];
      for (let i = 0; i < vezes; i += 1) {
        tentativas.push(
          await rodarUma(caso).catch((err: unknown) => ({
            textos: [],
            ferramentas: [],
            impedimentos: [],
            falhas: [`o turno quebrou: ${err instanceof Error ? err.message.slice(0, 200) : String(err)}`],
          })),
        );
      }
      const r: ResultadoDoCaso = { caso: caso.id, situacao: caso.situacao, aprovado: tentativas.every((t) => t.falhas.length === 0), tentativas };
      input.aoTerminarCaso?.(versao, r);
      return r;
    });

    resultados.push({
      versao,
      numero: rows[0]?.version_number ?? null,
      aprovados: casos.filter((c) => c.aprovado).length,
      total: casos.length,
      casos,
    });
  }
  return resultados;
}

