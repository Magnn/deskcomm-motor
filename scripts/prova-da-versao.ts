/**
 * A prova da versão: roda as mesmas conversas de prova em duas (ou mais) versões de um agente e mostra, lado a lado,
 * o que cada uma acertou e errou — antes de publicar. Ver `lib/agent-engine/prova/`.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/prova-da-versao.ts \
 *     --org <organization_id> --agente <agent_id> --versoes <versao_atual>,<versao_nova> \
 *     --casos /caminho/casos.json [--vezes 2] [--paralelo 3] [--saida relatorio.json]
 *
 * Roda onde o motor roda (no contêiner do worker, com as variáveis dele). Nada é enviado nem escrito no CRM; cada
 * turno gasta modelo como um "Testar" da tela (`llm_calls`, purpose `agent_preview`).
 *
 * Sai com código 1 quando a ÚLTIMA versão aprova menos casos que a primeira (ou quebra um caso que a primeira
 * aprovava) — dá para usar como trava antes de publicar.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { requestTurnDeps } from "../lib/agent-engine/agent/request-deps";
import { getRequestPool } from "../lib/agent-engine/db/request-pool";
import { arquivoDeCasosSchema, diferencas } from "../lib/agent-engine/prova/caso";
import { rodarProva } from "../lib/agent-engine/prova/rodar";

const { values } = parseArgs({
  options: {
    org: { type: "string" },
    agente: { type: "string" },
    versoes: { type: "string" },
    casos: { type: "string" },
    vezes: { type: "string", default: "1" },
    paralelo: { type: "string", default: "3" },
    saida: { type: "string" },
  },
});

function sair(msg: string): never {
  console.error(`\n${msg}\n`);
  process.exit(2);
}

async function main(): Promise<void> {
  if (!values.org || !values.agente || !values.versoes || !values.casos) sair("Uso: --org --agente --versoes A,B --casos arquivo.json");
  const lido = arquivoDeCasosSchema.safeParse(JSON.parse(readFileSync(values.casos, "utf8")));
  if (!lido.success) sair(`Arquivo de casos inválido:\n${JSON.stringify(lido.error.flatten(), null, 1)}`);
  const versoes = values.versoes.split(",").map((v) => v.trim()).filter(Boolean);

  const inicio = Date.now();
  const resultados = await rodarProva(getRequestPool(), requestTurnDeps(), {
    organizationId: values.org,
    agentId: values.agente,
    versoes,
    arquivo: lido.data,
    vezes: Number(values.vezes),
    paralelo: Number(values.paralelo),
    aoTerminarCaso: (v, r) => console.info(`${r.aprovado ? "✓" : "✗"} ${v.slice(0, 8)} ${r.caso}${r.aprovado ? "" : ` — ${[...new Set(r.tentativas.flatMap((t) => t.falhas))].join("; ")}`}`),
  });

  console.info(`\n═══ Prova da versão (${Math.round((Date.now() - inicio) / 1000)} s) ═══`);
  for (const r of resultados) {
    const vetos = r.casos.reduce((n, c) => n + c.tentativas.reduce((m, t) => m + t.impedimentos.length, 0), 0);
    console.info(`v${r.numero ?? "?"} (${r.versao.slice(0, 8)}): ${r.aprovados}/${r.total} casos aprovados · ${vetos} vetos do portão reescritos`);
  }
  const d = resultados.length > 1 ? diferencas(resultados) : { quebrou: [], consertou: [] };
  if (d.quebrou.length) console.info(`QUEBROU: ${d.quebrou.join(", ")}`);
  if (d.consertou.length) console.info(`consertou: ${d.consertou.join(", ")}`);
  if (values.saida) writeFileSync(values.saida, JSON.stringify(resultados, null, 1));

  const primeira = resultados[0]!;
  const ultima = resultados[resultados.length - 1]!;
  process.exit(resultados.length > 1 && (ultima.aprovados < primeira.aprovados || d.quebrou.length > 0) ? 1 : 0);
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exit(2);
});
