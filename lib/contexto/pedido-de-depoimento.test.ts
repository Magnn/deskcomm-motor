import { describe, expect, it } from 'vitest';

import { blocoDoPedidoDeDepoimento, devePedirDepoimento, respostaPediuDepoimento, type SituacaoDoPedido } from './pedido-de-depoimento';

const BASE: SituacaoDoPedido = {
  comprou: true,
  diasDesdeACompra: 5,
  jaPediuEm: null,
  turnoDela: true,
  sensivel: false,
  falasDela: ['oi cigana, tudo bem?'],
  turnoOcupado: false,
};

describe('quando pedir o depoimento', () => {
  it('cliente que pagou há alguns dias e escreveu: pede', () => {
    expect(devePedirDepoimento(BASE)).toBe(true);
  });

  it('fora da janela de dias não pede', () => {
    expect(devePedirDepoimento({ ...BASE, diasDesdeACompra: 1 })).toBe(false);
    expect(devePedirDepoimento({ ...BASE, diasDesdeACompra: 61 })).toBe(false);
    expect(devePedirDepoimento({ ...BASE, diasDesdeACompra: null })).toBe(false);
  });

  it('uma vez por pessoa', () => {
    expect(devePedirDepoimento({ ...BASE, jaPediuEm: '2026-12-01T00:00:00Z' })).toBe(false);
  });

  it('nunca a quem não comprou, em turno que não é dela, sensível ou ocupado', () => {
    expect(devePedirDepoimento({ ...BASE, comprou: false })).toBe(false);
    expect(devePedirDepoimento({ ...BASE, turnoDela: false })).toBe(false);
    expect(devePedirDepoimento({ ...BASE, sensivel: true })).toBe(false);
    expect(devePedirDepoimento({ ...BASE, turnoOcupado: true })).toBe(false);
  });

  it('quem diz que não mudou nada ou está mal não ouve pedido', () => {
    expect(devePedirDepoimento({ ...BASE, falasDela: ['até agora nada mudou'] })).toBe(false);
    expect(devePedirDepoimento({ ...BASE, falasDela: ['to muito triste hoje'] })).toBe(false);
    expect(devePedirDepoimento({ ...BASE, falasDela: ['quero reembolso'] })).toBe(false);
  });
});

describe('o pedido feito', () => {
  it('reconhece o pedido do áudio na resposta', () => {
    expect(respostaPediuDepoimento('Se quiser, me grava um áudio contando como está sendo?')).toBe(true);
    expect(respostaPediuDepoimento('Posso mostrar seu áudio para outras pessoas?')).toBe(true);
    expect(respostaPediuDepoimento('Que bom que você está bem!')).toBe(false);
  });

  it('bloco vazio quando não é a hora', () => {
    expect(blocoDoPedidoDeDepoimento(false)).toBe('');
    expect(blocoDoPedidoDeDepoimento(true)).toContain('PEDIDO DE DEPOIMENTO');
  });
});
