import { currentExecutionBoundary, guardServiceEffect } from "@/lib/atendimento/fronteira-server";
/**
 * O `RetornoDb` sobre `pg.Pool` — o lado do motor do agente.
 *
 * Existe pelo mesmo motivo do adaptador do Supabase: a REGRA do retorno é uma só
 * (`./retorno.ts`) e o que muda entre os dois runtimes é apenas como se fala com
 * o banco. O motor roda fora do request, sem client do Supabase; o Next roda
 * dentro. Sem esta separação, a validação de janela e o guard anti-empilhamento
 * existiriam duas vezes e divergiriam no primeiro ajuste.
 *
 * `import type` no `pg`: o tipo é apagado na compilação, então este módulo pode
 * ser importado pelo bundle do Next sem arrastar o driver — mesma disciplina de
 * `lib/leads/agent-activity.ts`.
 */
import type pg from "pg";

import { TRABALHOS_DA_ENTREGA } from "@/lib/entrega/guia-de-entrega";
import { EXTRA_DO_RESTANTE, restanteDoCombinado, restanteSemRetorno } from "@/lib/preco/restante";

import { situacaoDoRetorno, type RetornoAgendado, type RetornoDb } from "./retorno";

const COLUNAS =
  "id, contact_id, next_run_at, enabled, payload, cancelled_at, cancel_reason";

interface LinhaDeCron {
  id: string;
  contact_id?: string | null;
  next_run_at?: Date | string | null;
  enabled?: boolean | null;
  payload?: Record<string, unknown> | null;
  cancelled_at?: Date | string | null;
  cancel_reason?: string | null;
  /** Presente quando a query projeta o instante prometido direto do payload. */
  promised_at?: string | null;
}

function iso(v: Date | string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString() : v;
}

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

function paraRetorno(row: LinhaDeCron, contactIdPadrao: string): RetornoAgendado {
  const payload = row.payload ?? {};
  return {
    id: row.id,
    contactId: row.contact_id ?? contactIdPadrao,
    quando: iso(row.next_run_at) ?? "",
    prometidoPara: texto(payload.promised_at) ?? texto(row.promised_at),
    situacao: situacaoDoRetorno({
      enabled: row.enabled ?? true,
      cancelled_at: iso(row.cancelled_at),
    }),
    motivo: texto(payload.reason) ?? "Retorno agendado",
    promessa: texto(payload.promise),
    canceladoEm: iso(row.cancelled_at),
    motivoDoCancelamento: row.cancel_reason ?? null,
  };
}

export function criaRetornoDbPg(db: pg.Pool): RetornoDb {
  return {
    async buscaRetornoVivo(orgId, contactId) {
      const { rows } = await db.query<LinhaDeCron>(
        `select ${COLUNAS}, (payload->>'promised_at') as promised_at
           from cron_jobs
          where organization_id = $1 and contact_id = $2
            and kind = 'at' and job_kind = 'followup_turn' and enabled = true
          order by next_run_at asc
          limit 1`,
        [orgId, contactId],
      );
      const row = rows[0];
      return row ? paraRetorno(row, contactId) : null;
    },

    async insere(orgId, input) {
      await guardServiceEffect();
      const boundary = currentExecutionBoundary();
      const { rows } = await db.query<LinhaDeCron>(
        `insert into cron_jobs
           (organization_id, contact_id, kind, job_kind, payload, next_run_at)
         values ($1, $2, 'at', 'followup_turn', $3, $4)
         returning ${COLUNAS}`,
        [orgId, input.contactId, { ...input.payload, service_boundary: boundary, conversation_id: boundary?.conversation_id }, input.quando],
      );
      const row = rows[0];
      if (row === undefined) throw new Error("retorno_insert_failed: sem linha");
      return paraRetorno(row, input.contactId);
    },

    async buscaPorId(orgId, retornoId) {
      const { rows } = await db.query<LinhaDeCron>(
        `select ${COLUNAS} from cron_jobs
          where organization_id = $1 and id = $2
            and kind = 'at' and job_kind = 'followup_turn'`,
        [orgId, retornoId],
      );
      const row = rows[0];
      return row ? paraRetorno(row, row.contact_id ?? "") : null;
    },

    async marcaCancelado(orgId, retornoId, quando, motivo) {
      const { rowCount } = await db.query(
        `update cron_jobs
            set enabled = false, cancelled_at = $3, cancel_reason = $4, updated_at = now()
          where organization_id = $1 and id = $2
            and kind = 'at' and job_kind = 'followup_turn' and enabled = true`,
        [orgId, retornoId, quando, motivo.slice(0, 200)],
      );
      return (rowCount ?? 0) > 0;
    },

    async lista(orgId, contactId, limite) {
      const { rows } = await db.query<LinhaDeCron>(
        `select ${COLUNAS} from cron_jobs
          where organization_id = $1 and contact_id = $2
            and kind = 'at' and job_kind = 'followup_turn'
          order by next_run_at desc
          limit $3`,
        [orgId, contactId, limite],
      );
      return rows.map((r) => paraRetorno(r, contactId));
    },
  };
}

/** Por quanto tempo depois da data o valor combinado ainda vale. */
export const VALIDADE_DO_VALOR_COMBINADO_DIAS = 7;

/**
 * O valor combinado mais recente deste contato, em centavos — de um retorno ainda por vir ou
 * que disparou há até `VALIDADE_DO_VALOR_COMBINADO_DIAS` dias. Retorno cancelado não conta.
 *
 * Lê também o retorno JÁ DISPARADO de propósito: na data a linha se desabilita (one-shot), e é
 * justamente dali em diante — a mensagem do dia e a resposta da pessoa — que o valor precisa valer.
 */
export async function buscaRestanteCombinado(
  db: pg.Pool,
  orgId: string,
  contactId: string,
  listPriceCents: number,
  degrausCents: readonly number[] = [],
): Promise<number | null> {
  const { rows } = await db.query<{ texto: string; guardado: string | null; criado: Date }>(
    `select concat_ws(' ', payload->>'reason', payload->>'promise') as texto,
            payload->>'restante_cents' as guardado, created_at as criado
       from cron_jobs
      where organization_id = $1 and contact_id = $2
        and kind = 'at' and job_kind = 'followup_turn'
        and cancelled_at is null
        and concat_ws(' ', payload->>'reason', payload->>'promise') ilike '%restante%'
        and next_run_at > now() - make_interval(days => $3)
      order by next_run_at desc
      limit 1`,
    [orgId, contactId, VALIDADE_DO_VALOR_COMBINADO_DIAS],
  );
  const retorno = rows[0];
  if (retorno === undefined) {
    // Entrada paga sem dia marcado: o restante sai do livro de receita (ver `restanteSemRetorno`).
    const { rows: cobrancas } = await db.query<{ produto: string | null; centavos: number; extra: string | null }>(
      `select metadata->>'produto' as produto, amount_cents::int as centavos, metadata->>'extra' as extra
         from revenue_ledger
        where organization_id = $1 and contact_id = $2 and event_type = 'charge'
          and occurred_at > now() - interval '30 days'`,
      [orgId, contactId],
    );
    return restanteSemRetorno(cobrancas, Object.values(TRABALHOS_DA_ENTREGA), listPriceCents, degrausCents);
  }
  const { rows: livro } = await db.query<{ pago: string; do_restante: string }>(
    `select coalesce(sum(amount_cents) filter (where metadata->>'extra' is null), 0) as pago,
            coalesce(sum(amount_cents) filter (where metadata->>'extra' = $4 and occurred_at >= $3), 0) as do_restante
       from revenue_ledger
      where organization_id = $1 and contact_id = $2 and event_type = 'charge'`,
    [orgId, contactId, retorno.criado, EXTRA_DO_RESTANTE],
  );
  const guardado = Number(retorno.guardado);
  const combinado = restanteDoCombinado({
    guardadoCents: Number.isInteger(guardado) && guardado > 0 ? guardado : null,
    texto: retorno.texto,
    listPriceCents,
    pagoCents: Number(livro[0]?.pago ?? 0),
  });
  if (combinado === null) return null;
  // O Pix do restante desconta: pago em partes, segue em aberto até fechar.
  const falta = combinado - Number(livro[0]?.do_restante ?? 0);
  return falta > 0 ? falta : null;
}

/**
 * Para quando o restante foi combinado: o mesmo retorno que `buscaRestanteCombinado` lê, com a data prometida
 * (ou a do disparo, quando o agente não guardou a promessa). `null` sem retorno de restante na validade.
 */
export async function buscaDataDoRestante(db: pg.Pool, orgId: string, contactId: string): Promise<string | null> {
  const { rows } = await db.query<{ quando: Date | string | null; prometido: string | null }>(
    `select next_run_at as quando, payload->>'promised_at' as prometido
       from cron_jobs
      where organization_id = $1 and contact_id = $2
        and kind = 'at' and job_kind = 'followup_turn'
        and cancelled_at is null
        and concat_ws(' ', payload->>'reason', payload->>'promise') ilike '%restante%'
        and next_run_at > now() - make_interval(days => $3)
      order by next_run_at desc
      limit 1`,
    [orgId, contactId, VALIDADE_DO_VALOR_COMBINADO_DIAS],
  );
  const r = rows[0];
  return r ? (texto(r.prometido) ?? iso(r.quando)) : null;
}

/**
 * Nossas falas desde que o retorno em vigor foi marcado (até `VALIDADE_DO_VALOR_COMBINADO_DIAS`), para ler o valor combinado
 * quando o retorno não o guardou. 04/12/2026: o Nelson combinou R$ 60 para o dia 4, a agente repetiu "R$ 60 segue de pé"
 * por dias, mas o retorno não guardou o valor e, no dia, o turno (que só vê a ponta da conversa) cobrou R$ 130.
 */
export async function falasDesdeORetorno(db: pg.Pool, orgId: string, contactId: string): Promise<Array<{ direction: "outbound"; body: string }>> {
  const { rows } = await db.query<{ body: string | null }>(
    `select m.body
       from messages m
       join conversations c on c.id = m.conversation_id and c.organization_id = m.organization_id
      where m.organization_id = $1 and c.contact_id = $2 and m.direction = 'outbound'
        and m.created_at >= (select min(j.created_at) from cron_jobs j
                              where j.organization_id = $1 and j.contact_id = $2
                                and j.kind = 'at' and j.job_kind = 'followup_turn' and j.cancelled_at is null
                                and j.next_run_at > now() - make_interval(days => $3))
      order by m.created_at
      limit 500`,
    [orgId, contactId, VALIDADE_DO_VALOR_COMBINADO_DIAS],
  );
  return rows.map((r) => ({ direction: "outbound" as const, body: r.body ?? "" }));
}

export async function buscaValorCombinado(db: pg.Pool, orgId: string, contactId: string): Promise<number | null> {
  const { rows } = await db.query<{ valor: string | number | null }>(
    `select payload->>'agreed_price_cents' as valor
       from cron_jobs
      where organization_id = $1 and contact_id = $2
        and kind = 'at' and job_kind = 'followup_turn'
        and cancelled_at is null
        and payload->>'agreed_price_cents' is not null
        and next_run_at > now() - make_interval(days => $3)
      order by next_run_at desc
      limit 1`,
    [orgId, contactId, VALIDADE_DO_VALOR_COMBINADO_DIAS],
  );
  const valor = Number(rows[0]?.valor);
  return Number.isInteger(valor) && valor > 0 ? valor : null;
}