import { describe, expect, it } from 'vitest';
import { avisoDevidoAoContato, avisoForaDoBrasilDevido, type LoadedDisclosureTemplate } from './template';
import { disclosureGate } from '../before-send';
import type { Queryable } from '../../queue/queue';

const AVISO = 'Este atendimento é feito por  inteligência artificial.';

/** Banco de mentira: devolve o telefone e se o aviso já saiu, e guarda as consultas. */
function banco(telefone: string | null, jaRecebeu: boolean) {
  const consultas: { sql: string; params: unknown[] }[] = [];
  const db = {
    query: async (sql: string, params: unknown[]) => {
      consultas.push({ sql, params });
      if (sql.includes('from contacts')) return { rows: [{ phone_number: telefone }] };
      if (sql.includes('from messages')) return { rows: [{ ja: jaRecebeu }] };
      return { rows: [{ n: 0 }] };
    },
  } as unknown as Queryable;
  return { db, consultas };
}

const desde = new Date('2026-12-22T12:00:00Z');
const foraDoBrasil: LoadedDisclosureTemplate = { body: AVISO, versionId: 'v1', escopo: 'fora_do_brasil', desde };

describe('aviso de IA só para quem é de fora do Brasil', () => {
  it('número do Brasil nunca recebe', () => {
    expect(avisoForaDoBrasilDevido('+5569981087336', false)).toBe(false);
  });

  it('número de fora recebe até o texto chegar a ele uma vez', () => {
    expect(avisoForaDoBrasilDevido('+351912345678', false)).toBe(true);
    expect(avisoForaDoBrasilDevido('+351912345678', true)).toBe(false);
  });

  it('sem telefone (Messenger) não recebe: o país vem do DDI', () => {
    expect(avisoForaDoBrasilDevido(null, false)).toBe(false);
  });

  it('procura o TEXTO do aviso nas mensagens enviadas desde que ele entrou no ar', async () => {
    const { db, consultas } = banco('+17815550123', false);
    expect(await avisoDevidoAoContato(db, 'org', 'contato', foraDoBrasil)).toBe(true);
    const msgs = consultas.find((c) => c.sql.includes('from messages'));
    expect(msgs?.params).toContain(desde);
    expect(msgs?.params).toContain('este atendimento é feito por inteligência artificial.');
  });

  it('já recebeu o texto: não repete', async () => {
    const { db } = banco('+17815550123', true);
    expect(await avisoDevidoAoContato(db, 'org', 'contato', foraDoBrasil)).toBe(false);
  });

  it('número do Brasil nem procura nas mensagens', async () => {
    const { db, consultas } = banco('+5511999998888', false);
    expect(await avisoDevidoAoContato(db, 'org', 'contato', foraDoBrasil)).toBe(false);
    expect(consultas.some((c) => c.sql.includes('from messages'))).toBe(false);
  });

  it("escopo 'todos' segue o 1º envio aceito de sempre", async () => {
    const { db, consultas } = banco('+5511999998888', false);
    expect(await avisoDevidoAoContato(db, 'org', 'contato', { ...foraDoBrasil, escopo: 'todos' })).toBe(true);
    expect(consultas.some((c) => c.sql.includes('send_ledger'))).toBe(true);
  });

  it('o portão abre a mensagem com o aviso quando ele é devido', () => {
    const r = disclosureGate.evaluate({
      body: 'Oi, meu bem!',
      disclosure: { template: AVISO, isFirstOutbound: true, mode: 'inject' },
    } as never);
    expect(r).toMatchObject({ pass: true, amendBody: `${AVISO}\n\nOi, meu bem!` });
  });

  it('template da Meta não é emendado (o texto aprovado é o que sai)', () => {
    const r = disclosureGate.evaluate({
      body: 'Oi! Guardei a sua leitura.',
      messagingWindow: { lastInboundAt: null, isTemplate: true },
      disclosure: { template: AVISO, isFirstOutbound: true, mode: 'inject' },
    } as never);
    expect(r).toEqual({ pass: true });
  });
});
