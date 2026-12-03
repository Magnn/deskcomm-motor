import { describe, expect, it } from 'vitest';

import { LEGENDA_DO_RELATORIO } from '@/lib/preco/relatorio-pronto';

import { decidirEntrega, motivoDaEntrega } from './entrega-de-relatorio-pago';

const config = {
  pricing: {
    enabled: true,
    list_price_cents: 13000,
    steps: [],
    extras: [
      { name: 'Sinastria Amorosa', price_cents: 6700, when: 'Quando ela pedir a sinastria.', report: { kind: 'sinastria', title: 'O Código da Conexão' } },
      { name: 'Pergunta nova', price_cents: 2700, when: 'Quando ela pedir outra pergunta.' },
    ],
  },
};

describe('a rede da entrega do relatório pago (03/12/2026)', () => {
  it('relatório pago sem o PDF acorda a agente uma vez, depois vira aviso', () => {
    expect(decidirEntrega({ extra: 'sinastria-amorosa', acordada: false, config, legendas: null })).toEqual({ acao: 'acordar', nome: 'Sinastria Amorosa' });
    expect(decidirEntrega({ extra: 'sinastria-amorosa', acordada: true, config, legendas: [] })?.acao).toBe('avisar');
  });

  it('com o PDF na conversa, ou fora de relatório, não faz nada', () => {
    expect(decidirEntrega({ extra: 'sinastria-amorosa', acordada: false, config, legendas: [`${LEGENDA_DO_RELATORIO} O Código da Conexão`] })).toBeNull();
    expect(decidirEntrega({ extra: 'pergunta-nova', acordada: false, config, legendas: null })).toBeNull();
    expect(decidirEntrega({ extra: 'sinastria-amorosa', acordada: false, config: null, legendas: null })).toBeNull();
  });

  it('pagamento de 2 unidades com um PDF só: ainda falta um', () => {
    const um = [`${LEGENDA_DO_RELATORIO} O Código da Conexão`];
    expect(decidirEntrega({ extra: 'sinastria-amorosa', quantidade: 2, acordada: false, config, legendas: um })?.acao).toBe('acordar');
    expect(decidirEntrega({ extra: 'sinastria-amorosa', quantidade: 2, acordada: false, config, legendas: [...um, ...um] })).toBeNull();
  });

  it('o turno acordado entrega numa chamada só, sem cobrar', () => {
    const m = motivoDaEntrega('Sinastria Amorosa', 20);
    expect(m).toContain('ÚNICA');
    expect(m).toContain('Não cobre nada');
  });
});
