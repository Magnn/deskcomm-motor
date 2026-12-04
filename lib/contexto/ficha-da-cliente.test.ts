import { describe, expect, it } from 'vitest';

import { blocoDaFicha, lerFicha, pedidoDaFicha, temaQueCabeNaFicha } from './ficha-da-cliente';

const PRODUTOS = ['Abertura do Coração', 'Abertura da Prosperidade', 'Limpeza e Proteção', 'Desbloqueio dos Caminhos'];

describe('ficha da cliente', () => {
  it('lê o caso da Roseli: trabalho e casa, companheiro falecido, nenhum depoimento de volta', () => {
    const f = lerFicha(
      'Aqui está: {"assunto":"trabalho","outra_pessoa":"falecida","luto":true,"trabalho":"abertura da prosperidade","depoimentos":[]}',
      PRODUTOS,
      3,
    );
    expect(f).toEqual({ assunto: 'trabalho', outraPessoa: 'falecida', luto: true, trabalho: 'Abertura da Prosperidade', depoimentos: [] });
  });

  it('o que não bate com as listas vira neutro; índice fora da lista sai', () => {
    expect(lerFicha('{"assunto":"x","outra_pessoa":"y","trabalho":"Inventado","depoimentos":[0,7,0,"1"]}', PRODUTOS, 3)).toEqual({
      assunto: 'outro',
      outraPessoa: 'nenhuma',
      luto: false,
      trabalho: null,
      depoimentos: [0],
    });
  });

  it('sem JSON não há ficha', () => {
    expect(lerFicha('não sei', PRODUTOS, 3)).toBeNull();
    expect(lerFicha('{quebrado', PRODUTOS, 3)).toBeNull();
  });

  it('pessoa falecida é luto mesmo se o modelo esquecer a flag', () => {
    expect(lerFicha('{"assunto":"amor","outra_pessoa":"falecida","luto":false}', PRODUTOS, 0)?.luto).toBe(true);
  });

  it('o bloco manda o trabalho do assunto e a trava do luto', () => {
    const b = blocoDaFicha({ assunto: 'trabalho', outraPessoa: 'falecida', luto: true, trabalho: 'Abertura da Prosperidade', depoimentos: [] });
    expect(b).toContain('*Abertura da Prosperidade*');
    expect(b).toContain('ELA ESTÁ DE LUTO');
    expect(b).toContain('NUNCA fale em a pessoa voltar');
    expect(blocoDaFicha(null)).toBe('');
  });

  it('Sinastria não se vende a quem perdeu a pessoa; o resto passa', () => {
    const sinastria = { name: 'O Código da Conexão', report: { kind: 'sinastria' } };
    const pergunta = { name: 'Pergunta nova', report: null };
    const luto = { assunto: 'luto' as const, outraPessoa: 'falecida' as const, luto: true, trabalho: null, depoimentos: [] };
    expect(temaQueCabeNaFicha(sinastria, luto)).toBeNull();
    expect(temaQueCabeNaFicha(pergunta, luto)).toBe(pergunta);
    expect(temaQueCabeNaFicha(sinastria, null)).toBe(sinastria);
  });

  it('o pedido leva as falas, o catálogo e os depoimentos numerados', () => {
    const p = pedidoDaFicha(['sou encarregada'], PRODUTOS, ['o marido voltou']);
    expect(p).toContain('- sou encarregada');
    expect(p).toContain('0: o marido voltou');
    expect(p).toContain('- Abertura da Prosperidade');
  });
});
