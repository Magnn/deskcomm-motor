/**
 * VARREDURA DA VIGIA — só leitura. Roda os detectores de `lib/vigia/registro.ts` nas conversas de um agente com
 * atividade nos últimos N dias e imprime quantos achados cada um teve, com exemplos (sem telefone nem nome).
 *
 *   node --import tsx scripts/vigia-rodar.ts --agente <uuid> [--dias 14] [--exemplos 3]
 *
 * Não grava nada: é a medição antes da tabela e da rodada agendada (PR seguinte).
 * shortcut: lê as conversas da organização do agente, não as que ele atendeu; vale enquanto a org tem um agente
 * principal — a rodada agendada vai filtrar pela sessão do agente.
 */
import pg from "pg";

import { DETECTORES, vigiar, type Achado } from "../lib/vigia/registro";

const arg = (nome: string, padrao?: string) => {
  const i = process.argv.indexOf(`--${nome}`);
  return i > -1 ? process.argv[i + 1] : padrao;
};
const agente = arg("agente");
const dias = Number(arg("dias", "14"));
const exemplos = Number(arg("exemplos", "3"));
if (!agente || !/^[0-9a-f-]{36}$/.test(agente)) throw new Error("--agente <uuid> obrigatório");

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? process.env.SUPABASE_DB_URL,
});
const tirarContato = (t: string) =>
  t.replace(/\+?\d[\d\s().-]{8,}\d/g, "[número]").replace(/\S+@\S+\.\S+/g, "[e-mail]");

async function main(): Promise<void> {
  try {
    const {
      rows: [ag],
    } = await pool.query<{ organization_id: string; config: Record<string, unknown> | null }>(
      "select organization_id, config from ai_agents where id = $1",
      [agente],
    );
    if (!ag) throw new Error("agente não encontrado");
    const preco = (ag.config?.pricing ?? {}) as Record<string, unknown>;
    // O roteiro publicado também é tabela: valores que ele escreve (âncoras, extras) não são inventados.
    const { rows: [versao] } = await pool.query<{ v: unknown }>(
      `select to_jsonb(v) as v from ai_agent_versions v join ai_agents a on a.published_version_id = v.id where a.id = $1`,
      [agente],
    );
    const tabela = { config: ag.config, versao: versao?.v ?? null };

    const { rows: conversas } = await pool.query<{ id: string }>(
      `select distinct conversation_id as id from messages
      where organization_id = $1 and direction = 'inbound' and created_at > now() - make_interval(days => $2)`,
      [ag.organization_id, dias],
    );

    const porDetector = new Map<string, { conversa: string; achado: Achado }[]>();
    for (const c of conversas) {
      const { rows: msgs } = await pool.query(
        `select direction, body, created_at::text from messages
        where organization_id = $1 and conversation_id = $2 and created_at > now() - make_interval(days => $3)
        order by created_at`,
        [ag.organization_id, c.id, dias + 3],
      );
      for (const a of vigiar(msgs, preco, tabela)) {
        const lista = porDetector.get(a.detector) ?? [];
        lista.push({ conversa: c.id, achado: a });
        porDetector.set(a.detector, lista);
      }
    }

    console.info(`vigia: ${conversas.length} conversas em ${dias} dias`);
    for (const d of DETECTORES) {
      const lista = porDetector.get(d.id) ?? [];
      const convs = new Set(lista.map((x) => x.conversa)).size;
      console.info(`\n## ${d.id} — ${lista.length} achados em ${convs} conversas (dono: ${d.dono})`);
      for (const { conversa, achado } of lista.slice(-exemplos)) {
        console.info(`- ${conversa} ${achado.rodadaEm} | ${achado.detalhe}`);
        console.info(`  ela: ${tirarContato(achado.ela).replace(/\n/g, " / ").slice(0, 160)}`);
        console.info(
          `  agente: ${tirarContato(achado.resposta).replace(/\n/g, " / ").slice(0, 220)}`,
        );
      }
    }
  } finally {
    await pool.end();
  }
}

void main();
