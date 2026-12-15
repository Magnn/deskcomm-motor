import { describe, expect, it } from 'vitest';

import { etapaDaConversa, PRECO_DITO_SQL, roteiroDaEtapa, semMarcas } from './roteiro-por-etapa';

const roteiro = [
  'QUEM VOCÊ É',
  'A mentora.',
  '[[ETAPA: antes_do_preco | Motores 1 a 8: a leitura das cartas.]]',
  'MOTOR 1 — CHEGADA',
  'Balão 1.',
  '[[/ETAPA]]',
  '[[ETAPA: depois_do_preco cliente | Negociação: o que fazer quando não cabe.]]',
  'NEGOCIAÇÃO',
  'Primeira vez.',
  '[[/ETAPA]]',
  'NUNCA prometa resultado.',
].join('\n');

describe('roteiroDaEtapa', () => {
  it('a etapa leva o capítulo dela inteiro e só o resumo dos outros', () => {
    const r = roteiroDaEtapa(roteiro, 'antes_do_preco');
    expect(r).toContain('MOTOR 1 — CHEGADA');
    expect(r).not.toContain('Primeira vez.');
    expect(r).toContain('(Negociação: o que fazer quando não cabe. Não se aplica nesta etapa da conversa.)');
    expect(r).toContain('QUEM VOCÊ É');
    expect(r).toContain('NUNCA prometa resultado.');
    expect(r).not.toContain('[[');
  });

  it('um capítulo pode valer em várias etapas', () => {
    expect(roteiroDaEtapa(roteiro, 'cliente')).toContain('Primeira vez.');
    expect(roteiroDaEtapa(roteiro, 'depois_do_preco')).toContain('Primeira vez.');
    expect(roteiroDaEtapa(roteiro, 'cliente')).not.toContain('Balão 1.');
  });

  it('sem etapa (retomada, teste), o roteiro inteiro sem as marcas', () => {
    expect(roteiroDaEtapa(roteiro, null)).toBe(semMarcas(roteiro));
    expect(roteiroDaEtapa(roteiro, null)).toContain('Balão 1.');
    expect(roteiroDaEtapa(roteiro, null)).toContain('Primeira vez.');
  });

  it('roteiro sem marcas sai idêntico', () => {
    const simples = 'Você é a atendente.\n\nSeja breve.';
    expect(roteiroDaEtapa(simples, 'cliente')).toBe(simples);
    expect(semMarcas(simples)).toBe(simples);
  });

  it('marca sem fechamento: lê o roteiro inteiro, nunca de menos', () => {
    const quebrado = 'A\n[[ETAPA: cliente | X.]]\nB';
    expect(roteiroDaEtapa(quebrado, 'antes_do_preco')).toBe('A\nB');
  });
});

describe('etapaDaConversa', () => {
  it('preço dito fora da janela do turno: o fato do banco segura a etapa depois do preço', () => {
    // 15/12/2026: em 36% dos turnos depois do preço o último valor estava a mais de 40 mensagens.
    const janelaSemPreco = [{ direction: 'outbound', body: 'Conseguiu copiar a chave?' }];
    expect(etapaDaConversa({ comprou: false, mensagens: janelaSemPreco, precoDitoNoBanco: true })).toBe('depois_do_preco');
    expect(etapaDaConversa({ comprou: false, mensagens: janelaSemPreco, precoDitoNoBanco: false })).toBe('antes_do_preco');
    expect(etapaDaConversa({ comprou: false, mensagens: janelaSemPreco })).toBe('antes_do_preco');
  });

  it('a régua SQL do preço é a mesma do código', () => {
    expect(PRECO_DITO_SQL).toBe('R\\$[[:space:]]?[0-9]');
  });

  it('quem pagou é cliente; valor dito por nós é depois do preço; senão antes', () => {
    expect(etapaDaConversa({ comprou: true, mensagens: [] })).toBe('cliente');
    expect(etapaDaConversa({ comprou: false, mensagens: [{ direction: 'outbound', body: 'É *R$ 130*, uma vez só.' }] })).toBe('depois_do_preco');
    expect(etapaDaConversa({ comprou: false, mensagens: [{ direction: 'inbound', body: 'paguei R$ 50 noutro lugar' }] })).toBe('antes_do_preco');
  });
});
