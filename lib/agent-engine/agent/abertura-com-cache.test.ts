import { describe, expect, it } from 'vitest';

import type { LeadContext } from '../edge/crm/get-lead-context';
import { aberturaComCache, CABECALHO_DA_CONVERSA, CABECALHO_DAS_INSTRUCOES, mensagensDaConversa } from './abertura-com-cache';
import { ritualBlocks } from './inbound-turn';

const msg = (direction: 'inbound' | 'outbound', body: string, min: number) => ({
  direction,
  body,
  sent_at: `2026-12-21T10:${String(min).padStart(2, '0')}:00-03:00`,
});
const contexto = (mensagens: LeadContext['messages'], tags: string[]): LeadContext => ({
  lead_id: 'c1',
  contact: { name: 'Glaci', phone: '+5511999999999', email: null, tags, is_blocked: false },
  conversation_id: 'v1',
  last_human_decision: null,
  messages: mensagens,
});

const turno1 = [msg('inbound', 'Oi, quero uma leitura', 1), msg('outbound', 'Claro, me conta', 2), msg('inbound', 'É sobre o Jeymis', 3)];
const turno2 = [...turno1, msg('outbound', 'Entendi, meu bem', 4), msg('inbound', 'E agora?', 5)];

describe('abertura com cache (21/12/2026)', () => {
  for (const projeta of [false, true]) {
    it(`⭐ o turno seguinte começa IGUAL ao anterior até a última mensagem que ele tinha (projeta=${projeta})`, () => {
      const a = aberturaComCache({
        mensagens: mensagensDaConversa(contexto(turno1, ['lead']), projeta),
        instrucoes: 'LEITURA — REVELE A CARTA 1',
        abertura: ritualBlocks(null, null, contexto(turno1, ['lead']), '—', projeta).join('\n'),
        sufixos: ['## Agora 10:03'],
      });
      const b = aberturaComCache({
        mensagens: mensagensDaConversa(contexto(turno2, ['lead', 'pago']), projeta),
        instrucoes: 'LEITURA — REVELE A CARTA 2',
        abertura: ritualBlocks(null, null, contexto(turno2, ['lead', 'pago']), '—', projeta).join('\n'),
        sufixos: ['## Agora 10:05'],
      });
      // O trecho comum vai até a última mensagem do turno 1 (o resto muda: é o que paga preço cheio).
      const ultimaDoTurno1 = 'É sobre o Jeymis';
      const fimComum = a.indexOf(ultimaDoTurno1) + ultimaDoTurno1.length;
      expect(b.slice(0, fimComum)).toBe(a.slice(0, fimComum));
      expect(a.startsWith(CABECALHO_DA_CONVERSA)).toBe(true);
    });
  }

  it('a ordem é conversa → instruções do turno → abertura → sufixos', () => {
    const t = aberturaComCache({ mensagens: turno1, instrucoes: 'INSTR', abertura: 'RITUAL', sufixos: ['SUF'] });
    const pos = [CABECALHO_DA_CONVERSA, CABECALHO_DAS_INSTRUCOES, 'RITUAL', 'SUF'].map((p) => t.indexOf(p));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((x, y) => x - y)).toEqual(pos);
  });

  it('sem instruções no turno, o cabeçalho delas não aparece', () => {
    expect(aberturaComCache({ mensagens: [], instrucoes: '  ', abertura: 'R', sufixos: [] })).not.toContain(CABECALHO_DAS_INSTRUCOES);
  });

  it('o ritual não repete as mensagens (elas já estão na conversa), mas segue com o contato', () => {
    for (const projeta of [false, true]) {
      const ritual = ritualBlocks(null, null, contexto(turno1, ['lead']), '—', projeta).join('\n');
      expect(ritual).not.toContain('É sobre o Jeymis');
      expect(ritual).toContain('Glaci');
    }
  });
});
