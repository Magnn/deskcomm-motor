import { describe, expect, it } from 'vitest';

import { fechamentoChamouFerramenta } from './fechamento-pela-vitrine';

describe('fechamento pela vitrine', () => {
  it('⭐ sem texto e com chamada de ferramenta: pede de novo sem ferramentas', () => {
    expect(fechamentoChamouFerramenta({ text: '', toolCalls: [{ toolName: 'send_message' }] })).toBe(true);
    expect(fechamentoChamouFerramenta({ text: '  \n', toolCalls: [{}] })).toBe(true);
  });
  it('com o texto do checkpoint, segue (mesmo que tenha vindo uma chamada junto)', () => {
    expect(fechamentoChamouFerramenta({ text: '{"commitments":[]}', toolCalls: [] })).toBe(false);
    expect(fechamentoChamouFerramenta({ text: '{"commitments":[]}', toolCalls: [{}] })).toBe(false);
  });
  it('sem texto e sem chamada não é caso de ferramenta: o leitor do fechamento trata como ilegível', () => {
    expect(fechamentoChamouFerramenta({ text: '' })).toBe(false);
  });
});
