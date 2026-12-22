import { describe, expect, it } from 'vitest';
import { avisoDevidoAoContato, avisoEDevido, type LoadedDisclosureTemplate } from './template';
import { disclosureGate } from '../before-send';
import type { Queryable } from '../../queue/queue';

const AVISO = 'Este atendimento é feito por inteligência artificial.';

/** Banco de mentira: devolve o telefone e a contagem do ledger, e guarda as consultas. */
function banco(telefone: string | null, envios: number) {
  const consultas: { sql: string; params: unknown[] }[] = [];
  const db = {
    query: async (sql: string, params: unknown[]) => {
      consultas.push({ sql, params });
      if (sql.includes('from contacts')) return { rows: [{ phone_number: telefone }] };
      return { rows: [{ n: envios }] };
    },
  } as unknown as Queryable;
  return { db, consultas };
}

const desde = new Date('2026-12-22T12:00:00Z');
const foraDoBrasil: LoadedDisclosureTemplate = { body: AVISO, versionId: 'v1', escopo: 'fora_do_brasil', desde };

describe('aviso de IA só para quem é de fora do Brasil', () => {
  it('número do Brasil nunca recebe, nem no primeiro envio', () => {
    expect(avisoEDevido('fora_do_brasil', '+5569981087336', 0)).toBe(false);
  });

  it('número de fora recebe uma vez: no 1º envio desde que o aviso entrou no ar', () => {
    expect(avisoEDevido('fora_do_brasil', '+351912345678', 0)).toBe(true);
    expect(avisoEDevido('fora_do_brasil', '+351912345678', 1)).toBe(false);
  });

  it('sem telefone (Messenger) não recebe: o país vem do DDI', () => {
    expect(avisoEDevido('fora_do_brasil', null, 0)).toBe(false);
  });

  it("escopo 'todos' segue o de sempre: 1º envio, Brasil incluído", () => {
    expect(avisoEDevido('todos', '+5569981087336', 0)).toBe(true);
  });

  it('quem já conversava antes de ligar o aviso também recebe: o ledger conta só desde o texto no ar', async () => {
    const { db, consultas } = banco('+17815550123', 0);
    expect(await avisoDevidoAoContato(db, 'org', 'contato', foraDoBrasil)).toBe(true);
    const ledger = consultas.find((c) => c.sql.includes('send_ledger'));
    expect(ledger?.params).toContain(desde);
  });

  it('número do Brasil nem consulta o ledger', async () => {
    const { db, consultas } = banco('+5511999998888', 0);
    expect(await avisoDevidoAoContato(db, 'org', 'contato', foraDoBrasil)).toBe(false);
    expect(consultas.some((c) => c.sql.includes('send_ledger'))).toBe(false);
  });

  it('o portão abre a mensagem com o aviso quando ele é devido', () => {
    const r = disclosureGate.evaluate({
      body: 'Oi, meu bem!',
      disclosure: { template: AVISO, isFirstOutbound: true, mode: 'inject' },
    } as never);
    expect(r).toMatchObject({ pass: true, amendBody: `${AVISO}\n\nOi, meu bem!` });
  });
});
