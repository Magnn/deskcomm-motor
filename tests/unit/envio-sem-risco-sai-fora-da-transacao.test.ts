/**
 * NÚMERO SEM RISCO DE BANIMENTO ENVIA SEM CONEXÃO NA MÃO.
 *
 * Medido em 19–20/12/2026 num número oficial: 25 s entre as bolhas de um turno em média (p90 53 s),
 * e cada turno segurava uma conexão "idle in transaction" pela duração inteira do `send` (pausas,
 * voz, fotos) — até 80 s. O pool só admite `max − 2` envios com conexão (vagas-do-envio.ts).
 *
 * Contrato: a cadeia continua julgando sob o lock; quando aprova num canal sem `banRisk` (e sem Meet
 * nem resposta aprovada), o commit vem ANTES do `send`, e o registro de pacing/cópia vem depois,
 * pelo pool. No canal com risco (e no desconhecido, que é tratado como com risco) nada muda.
 */
import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';

import { envioDispensaATransacao, runBeforeSend, type RunBeforeSendArgs } from '@/lib/agent-engine/guardrails/before-send';

function poolFalso(eventos: string[], provider: string | undefined) {
  const client = {
    query: vi.fn(async (sql: string): Promise<{ rows: unknown[] }> => {
      const s = String(sql).toLowerCase().trim();
      if (s.includes('select provider from channel_sessions')) return { rows: provider ? [{ provider }] : [] };
      if (s.includes('pg_advisory_xact_lock')) eventos.push('lock');
      if (s === 'begin' || s === 'commit' || s === 'rollback') eventos.push(s);
      if (s.includes('insert into pacing_ledger')) eventos.push('pacing@client');
      return { rows: [] };
    }),
    release: vi.fn(() => eventos.push('release')),
  };
  const pool = {
    options: { max: 10 },
    connect: vi.fn(async () => {
      eventos.push('connect');
      return client;
    }),
    query: vi.fn(async (sql: string) => {
      const s = String(sql).toLowerCase();
      if (s.includes('insert into pacing_ledger')) eventos.push('pacing@pool');
      if (s.includes('insert into outbound_copies')) eventos.push('copia@pool');
      return { rows: [{ id: 'trace-1' }] };
    }),
  };
  return pool as unknown as pg.Pool;
}

function args(pool: pg.Pool, eventos: string[], extras: Partial<RunBeforeSendArgs> = {}): RunBeforeSendArgs {
  return {
    pool,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    tenantId: '00000000-0000-4000-8000-000000000001',
    leadId: '00000000-0000-4000-8000-000000000002',
    jobId: '00000000-0000-4000-8000-000000000003',
    channelSessionId: '00000000-0000-4000-8000-000000000004',
    body: 'Oi! Já te mando o que você pediu.',
    optedOutThisTurn: false,
    crmDailyLimit: null,
    now: new Date('2026-12-20T12:00:00.000Z'),
    rng: () => 0,
    sleep: async () => {},
    gates: [],
    send: async () => {
      eventos.push('send');
      return { kind: 'sent', idempotencyKey: 'k', messageId: 'm' };
    },
    ...extras,
  };
}

describe('envio fora da transação no canal sem risco de banimento', () => {
  it('⭐ número oficial: commit e release ANTES do send; registro depois, pelo pool', async () => {
    const eventos: string[] = [];
    const r = await runBeforeSend(args(poolFalso(eventos, 'meta_cloud'), eventos));

    expect(r.status).toBe('sent');
    expect(eventos).toEqual(['connect', 'begin', 'lock', 'commit', 'release', 'send', 'pacing@pool', 'copia@pool']);
  });

  it('canal com risco (WAHA): o send segue dentro da transação, como sempre', async () => {
    const eventos: string[] = [];
    const r = await runBeforeSend(args(poolFalso(eventos, 'waha'), eventos));

    expect(r.status).toBe('sent');
    expect(eventos).toEqual(['connect', 'begin', 'lock', 'send', 'pacing@client', 'commit', 'release']);
  });

  it('canal desconhecido é tratado como arriscado: segue sob a transação', async () => {
    const eventos: string[] = [];
    await runBeforeSend(args(poolFalso(eventos, undefined), eventos));

    expect(eventos.indexOf('send')).toBeLessThan(eventos.indexOf('commit'));
  });

  it('envio que não saiu de fato não é registrado', async () => {
    const eventos: string[] = [];
    await runBeforeSend(
      args(poolFalso(eventos, 'meta_cloud'), eventos, {
        send: async () => {
          eventos.push('send');
          return { kind: 'already_sent', idempotencyKey: 'k', messageId: 'm' } as never;
        },
      }),
    );

    expect(eventos).not.toContain('pacing@pool');
  });

  it('falha no registro depois do envio não vira "não enviou"', async () => {
    const eventos: string[] = [];
    const pool = poolFalso(eventos, 'meta_cloud');
    (pool as unknown as { query: unknown }).query = vi.fn(async (sql: string) => {
      if (String(sql).toLowerCase().includes('insert into pacing_ledger')) throw new Error('conexão caiu');
      return { rows: [{ id: 'trace-1' }] };
    });
    const a = args(pool, eventos);
    const r = await runBeforeSend(a);

    expect(r.status).toBe('sent');
    expect(a.log.warn).toHaveBeenCalled();
  });

  it('Meet e resposta aprovada não saem da transação', () => {
    expect(envioDispensaATransacao('meta_cloud', {})).toBe(true);
    expect(envioDispensaATransacao('waha', {})).toBe(false);
    expect(envioDispensaATransacao('meta_cloud', { meetingDelivery: {} as never })).toBe(false);
    expect(envioDispensaATransacao('meta_cloud', { approvedReply: {} as never })).toBe(false);
  });
});
