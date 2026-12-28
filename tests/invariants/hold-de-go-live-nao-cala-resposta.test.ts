import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

import { enforceHolds, reterAoPegarSeNumeroFora } from "@/lib/agent-engine/edge/crm/session-watchdog";

/**
 * O hold de go-live segura DISPARO, não RESPOSTA.
 *
 * Defeito medido numa instalação real (2026-08-18): número novo nasce em hold
 * `go_live` — fail-safe correto — e o `enforceHolds` olhava só o booleano
 * `health_hold_active`, mandando TODO `inbound_turn` da sessão para
 * `run_after = 'infinity'`. O lead escrevia "Oi", a tela dizia "IA atendendo",
 * o agente publicado nunca rodava, e o único sinal era um item de Central
 * marcado `info` falando de "outbound". Horas de silêncio.
 *
 * Invariante e não unidade porque o que pode quebrar é SQL: a regra vive num
 * `update … from channel_sessions left join channel_session_health` e o ramo
 * novo depende de `is distinct from` com linha de saúde possivelmente ausente —
 * semântica que só o Postgres decide.
 *
 * Roda contra o Postgres efêmero do `scripts/test-db.sh`, com o `baseline.sql`
 * aplicado — o mesmo arquivo que o kit self-host instala.
 */
const container = process.env.TEST_DB_CONTAINER;
if (!container) {
  throw new Error("TEST_DB_CONTAINER not set — rode via `pnpm test:db` (scripts/test-db.sh)");
}

const PORT = Number(process.env.TEST_DB_PORT ?? 54329);
const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres`,
  max: 2,
});

const ORG = "0be7a70a-2580-4000-8000-000000000101";
const CONTATO = "0be7a70a-2580-4000-8000-000000000102";
const SESSAO = "0be7a70a-2580-4000-8000-000000000103";
const CONVERSA = "0be7a70a-2580-4000-8000-000000000104";

async function enfileirar(kind: "inbound_turn" | "followup_turn", jaRetido = false): Promise<void> {
  const payload = jaRetido
    ? `jsonb_build_object('channel_session_id', $2::text, 'held_run_after', to_jsonb(now()))`
    : `jsonb_build_object('channel_session_id', $2::text)`;
  await pool.query(
    `insert into job_queue (organization_id, contact_id, kind, payload, status, run_after)
     values ($1, $3, $4, ${payload}, 'pending', ${jaRetido ? "'infinity'" : "now()"})`,
    [ORG, SESSAO, CONTATO, kind],
  );
}

async function estado(): Promise<Record<string, { retido: boolean }>> {
  const { rows } = await pool.query<{ kind: string; retido: boolean }>(
    `select kind, (payload ? 'held_run_after') as retido
     from job_queue where organization_id = $1`,
    [ORG],
  );
  return Object.fromEntries(rows.map((r) => [r.kind, { retido: r.retido }]));
}

async function saude(opts: {
  ativo: boolean;
  razao: string | null;
  statusDaSessao?: string;
}): Promise<void> {
  await pool.query(`update channel_sessions set status = $2 where id = $1`, [
    SESSAO,
    opts.statusDaSessao ?? "WORKING",
  ]);
  await pool.query(
    `insert into channel_session_health (organization_id, channel_session_id, status, health_hold_active, health_hold_reason)
     values ($1, $2, 'WORKING', $3, $4)
     on conflict (organization_id, channel_session_id)
     do update set health_hold_active = excluded.health_hold_active,
                   health_hold_reason = excluded.health_hold_reason`,
    [ORG, SESSAO, opts.ativo, opts.razao],
  );
}

beforeAll(async () => {
  await pool.query(
    `insert into organizations (id, slug, legal_name, display_name)
     values ($1, 'org-hold-go-live', 'Org Hold LTDA', 'Org Hold') on conflict (id) do nothing`,
    [ORG],
  );
  await pool.query(
    `insert into contacts (id, organization_id, name, phone_number)
     values ($1, $2, 'Lead do Hold', '+5511900000101') on conflict (id) do nothing`,
    [CONTATO, ORG],
  );
  await pool.query(
    `insert into channel_sessions (id, organization_id, waha_session_name, webhook_secret_encrypted, status)
     values ($1, $2, 'sessao-hold', '\\x00'::bytea, 'WORKING') on conflict (id) do nothing`,
    [SESSAO, ORG],
  );
  await pool.query(
    `insert into conversations (id, organization_id, contact_id, channel_session_id)
     values ($1, $2, $3, $4) on conflict (id) do nothing`,
    [CONVERSA, ORG, CONTATO, SESSAO],
  );
});

afterEach(async () => {
  await pool.query("delete from job_queue where organization_id = $1", [ORG]);
});

afterAll(async () => {
  await pool.query("delete from job_queue where organization_id = $1", [ORG]);
  await pool.query("delete from channel_session_health where organization_id = $1", [ORG]);
  await pool.query("delete from conversations where id = $1", [CONVERSA]);
  await pool.query("delete from channel_sessions where id = $1", [SESSAO]);
  await pool.query("delete from contacts where id = $1", [CONTATO]);
  await pool.query("delete from organizations where id = $1", [ORG]);
  await pool.end();
});

describe("enforceHolds sob hold de go-live", () => {
  it("retém o follow-up e DEIXA a resposta ao cliente passar", async () => {
    await saude({ ativo: true, razao: "go_live" });
    await enfileirar("inbound_turn");
    await enfileirar("followup_turn");

    const { held } = await enforceHolds(pool);

    expect(held).toBe(1);
    expect(await estado()).toEqual({
      inbound_turn: { retido: false },
      followup_turn: { retido: true },
    });
  });

  it("LIBERA resposta que ficou retida pela regra antiga (clone que atualiza)", async () => {
    // Quem já rodou a versão anterior tem `inbound_turn` parado em 'infinity'.
    // Atualizar o código não pode exigir mexer no banco à mão: o próprio tick
    // devolve o job à fila.
    await saude({ ativo: true, razao: "go_live" });
    await enfileirar("inbound_turn", true);
    await enfileirar("followup_turn", true);

    const { released } = await enforceHolds(pool);

    expect(released).toBe(1);
    expect(await estado()).toEqual({
      inbound_turn: { retido: false },
      followup_turn: { retido: true },
    });
  });
});

describe("enforceHolds nos holds que NÃO são go-live", () => {
  it("número degradado (block_rate) continua segurando os dois", async () => {
    // Aqui a suspeita recai sobre o próprio número, não sobre a iniciativa do
    // disparo — o comportamento anterior é o certo e não pode ter regredido.
    await saude({ ativo: true, razao: "block_rate" });
    await enfileirar("inbound_turn");
    await enfileirar("followup_turn");

    const { held } = await enforceHolds(pool);

    expect(held).toBe(2);
    expect(await estado()).toEqual({
      inbound_turn: { retido: true },
      followup_turn: { retido: true },
    });
  });

  it("canal fora do ar segura os dois, mesmo sem hold de saúde", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "STOPPED" });
    await enfileirar("inbound_turn");
    await enfileirar("followup_turn");

    const { held } = await enforceHolds(pool);

    expect(held).toBe(2);
    expect(await estado()).toEqual({
      inbound_turn: { retido: true },
      followup_turn: { retido: true },
    });
  });

  it("⭐ retorno agendado que só leva a conversa também é retido com o canal fora do ar (16/11/2026)", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "FAILED" });
    await pool.query(
      `insert into job_queue (organization_id, contact_id, kind, payload, status, run_after)
       values ($1, $2, 'followup_turn', jsonb_build_object('conversation_id', $3::text), 'pending', now())`,
      [ORG, CONTATO, CONVERSA],
    );

    const { held } = await enforceHolds(pool);

    expect(held).toBe(1);
    expect(await estado()).toEqual({ followup_turn: { retido: true } });
  });

  it("conversa que não é uuid no payload não derruba o tick: o job só não casa com número nenhum", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "FAILED" });
    await pool.query(
      `insert into job_queue (organization_id, contact_id, kind, payload, status, run_after)
       values ($1, $2, 'followup_turn', jsonb_build_object('conversation_id', 'nao-e-uuid'), 'pending', now())`,
      [ORG, CONTATO],
    );

    const { held } = await enforceHolds(pool);

    expect(held).toBe(0);
  });

  it("sem hold e com canal no ar, nada é retido e o que estava preso volta", async () => {
    await saude({ ativo: false, razao: null });
    await enfileirar("inbound_turn", true);
    await enfileirar("followup_turn", true);

    const { held, released } = await enforceHolds(pool);

    expect(held).toBe(0);
    expect(released).toBe(2);
    expect(await estado()).toEqual({
      inbound_turn: { retido: false },
      followup_turn: { retido: false },
    });
  });
});

describe("trava no instante em que o worker pega o job (16/11/2026)", () => {
  async function pegoPeloWorker(): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `insert into job_queue (organization_id, contact_id, kind, payload, status, run_after, locked_by, locked_at, attempts)
       values ($1, $2, 'followup_turn', jsonb_build_object('conversation_id', $3::text), 'running', now(), 'w1', now(), 1)
       returning id`,
      [ORG, CONTATO, CONVERSA],
    );
    return rows[0]!.id;
  }

  it("⭐ retorno nascido com o número FAILED volta retido sem rodar, e sai quando o número volta", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "FAILED" });
    const id = await pegoPeloWorker();

    expect(await reterAoPegarSeNumeroFora(pool, id, "w1")).toBe(true);
    const { rows } = await pool.query(
      `select status, attempts, locked_by, run_after = 'infinity' as parado from job_queue where id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ status: "pending", attempts: 0, locked_by: null, parado: true });

    await saude({ ativo: false, razao: null, statusDaSessao: "WORKING" });
    const { released } = await enforceHolds(pool);
    expect(released).toBe(1);
    expect(await estado()).toEqual({ followup_turn: { retido: false } });
  });

  it("com o número no ar, não mexe no job", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "WORKING" });
    const id = await pegoPeloWorker();

    expect(await reterAoPegarSeNumeroFora(pool, id, "w1")).toBe(false);
    const { rows } = await pool.query(`select status from job_queue where id = $1`, [id]);
    expect(rows[0]).toEqual({ status: "running" });
  });
});

/**
 * A conversa que está no APP não depende do número (21/12/2026). A resposta a quem escreveu pela área do cliente fica
 * na área (`canal-da-resposta.ts`) e não passa pelo WhatsApp — então o número caído não pode calar o chat do app.
 */
describe("conversa no app sobrevive ao número caído", () => {
  async function ultimaEntrada(origem: "area" | null, minutosAtras = 0): Promise<void> {
    await pool.query(
      `insert into messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, status, body, sent_at, metadata)
       values ($1, $2, $3, $4, 'text', 'inbound', 'delivered', 'oi', now() - make_interval(mins => $5), $6::jsonb)`,
      [ORG, CONVERSA, SESSAO, CONTATO, minutosAtras, JSON.stringify(origem ? { origem } : {})],
    );
  }

  async function naConversa(kind: "inbound_turn" | "followup_turn", jaRetido = false): Promise<void> {
    await pool.query(
      `insert into job_queue (organization_id, contact_id, kind, payload, status, run_after)
       values ($1, $2, $3, jsonb_build_object('conversation_id', $4::text, 'channel_session_id', $5::text)
               ${jaRetido ? "|| jsonb_build_object('held_run_after', to_jsonb(now()))" : ""},
               'pending', ${jaRetido ? "'infinity'" : "now()"})`,
      [ORG, CONTATO, kind, CONVERSA, SESSAO],
    );
  }

  afterEach(async () => {
    await pool.query("delete from messages where organization_id = $1", [ORG]);
  });

  it("⭐ número FAILED e a última mensagem dela veio do app: resposta e retorno seguem", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "FAILED" });
    await ultimaEntrada(null, 60);
    await ultimaEntrada("area");
    await naConversa("inbound_turn");
    await naConversa("followup_turn");

    const { held } = await enforceHolds(pool);

    expect(held).toBe(0);
    expect(await estado()).toEqual({
      inbound_turn: { retido: false },
      followup_turn: { retido: false },
    });
  });

  it("número FAILED e a última mensagem dela veio do WhatsApp: segue retido como sempre", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "FAILED" });
    await ultimaEntrada("area", 60);
    await ultimaEntrada(null);
    await naConversa("inbound_turn");

    const { held } = await enforceHolds(pool);

    expect(held).toBe(1);
    expect(await estado()).toEqual({ inbound_turn: { retido: true } });
  });

  it("hold de número degradado (block_rate) também não cala o app", async () => {
    await saude({ ativo: true, razao: "block_rate" });
    await ultimaEntrada("area");
    await naConversa("inbound_turn");

    const { held } = await enforceHolds(pool);

    expect(held).toBe(0);
  });

  it("⭐ turno retido antes de ela ir para o app volta com o número ainda FAILED", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "FAILED" });
    await naConversa("inbound_turn", true);
    await ultimaEntrada("area");

    const { released } = await enforceHolds(pool);

    expect(released).toBe(1);
    expect(await estado()).toEqual({ inbound_turn: { retido: false } });
  });

  it("o worker não devolve à fila o turno de quem está no app", async () => {
    await saude({ ativo: false, razao: null, statusDaSessao: "FAILED" });
    await ultimaEntrada("area");
    const { rows } = await pool.query<{ id: string }>(
      `insert into job_queue (organization_id, contact_id, kind, payload, status, run_after, locked_by, locked_at, attempts)
       values ($1, $2, 'inbound_turn', jsonb_build_object('conversation_id', $3::text), 'running', now(), 'w1', now(), 1)
       returning id`,
      [ORG, CONTATO, CONVERSA],
    );

    expect(await reterAoPegarSeNumeroFora(pool, rows[0]!.id, "w1")).toBe(false);
  });
});
