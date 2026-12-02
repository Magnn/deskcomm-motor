import { describe, expect, it } from 'vitest';

import { ecoaInstrucaoInterna } from './eco-da-instrucao';

describe('a instrução interna não vai à pessoa (02/12/2026)', () => {
  it('⭐ a fala do caso é recusada', () => {
    expect(ecoaInstrucaoInterna('Para cobrar, mande o link do trabalho no valor certo. Prefiro usar o link oficial: aqui vai ele.')).toBe(true);
    expect(ecoaInstrucaoInterna('é a *Pergunta da Terceira Pessoa*: escreve a marca que eu abro a mesa só pra essa pergunta.')).toBe(true);
  });
  it('fala normal, a marca sozinha e o link passam', () => {
    for (const f of [
      'O seu trabalho é *R$ 130*, uma vez só, sem mensalidade.',
      '[[PIX: Pergunta nova]]',
      'Conseguiu copiar a chave? Me manda o comprovante aqui.',
      'Se preferir pagar no cartão, é por este link: https://buy.stripe.com/abc',
      'Na primeira noite eu firmo os nomes e desato o nó.',
      'Não te procuro pra cobrar nada hoje.',
      'O coração ficou com a marca de quem amou de verdade.',
      'Vou deixar aqui o link oficial do trabalho.',
      'Quem tá em paz não precisa reescrever a história.',
    ]) {
      expect(ecoaInstrucaoInterna(f), f).toBe(false);
    }
  });
});
