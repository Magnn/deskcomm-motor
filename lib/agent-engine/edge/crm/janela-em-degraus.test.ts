import { describe, expect, it } from 'vitest';

import { DEGRAU_DA_JANELA, inicioEmDegrau } from './get-lead-context';

const faixa = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => de + i);

describe('janela do histórico em degraus (21/12/2026)', () => {
  it('⭐ com a conversa crescendo 2 mensagens por turno, o começo da janela fica parado por vários turnos', () => {
    // Janela de 80 mensagens pelo limite do SQL: o corte "natural" anda 2 por turno.
    const comecos = [102, 104, 106, 108, 110, 112, 114, 116, 118, 120].map((total) => {
      const ordens = faixa(total - 79, total);
      return ordens[inicioEmDegrau(ordens, 0)];
    });
    // O corte natural vai de 23 a 41 (10 turnos); a janela começa no 41 em todos eles.
    expect(new Set(comecos)).toEqual(new Set([41]));
  });

  it('nunca começa antes do que coube no orçamento, e perde menos que um degrau', () => {
    const ordens = faixa(37, 116);
    const i = inicioEmDegrau(ordens, 5); // o orçamento cortou até a ordem 42
    expect(ordens[i]).toBe(61);
    expect(ordens[i]! - 42).toBeLessThan(DEGRAU_DA_JANELA);
  });

  it('conversa que coube inteira, ou sem a posição, não muda', () => {
    expect(inicioEmDegrau(faixa(1, 30), 0)).toBe(0);
    expect(inicioEmDegrau([null, null, null], 1)).toBe(1);
  });

  it('não esvazia a janela: sobrando pouca mensagem depois do degrau, fica o corte do orçamento', () => {
    const ordens = faixa(22, 35); // 14 mensagens; o degrau (41) não existe aqui
    expect(inicioEmDegrau(ordens, 0)).toBe(0);
  });
});
