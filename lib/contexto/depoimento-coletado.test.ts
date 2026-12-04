import { describe, expect, it } from 'vitest';

import {
  conferirDepoimento,
  descricaoDoDepoimento,
  destinoDoDepoimento,
  marcaDeDepoimento,
  semAMarcaDeDepoimento,
  type FalaParaDepoimento,
} from './depoimento-coletado';

const AGORA = new Date('2026-12-04T15:00:00Z');
const fala = (id: string, minutosAtras: number, extra: Partial<FalaParaDepoimento>): FalaParaDepoimento => ({
  id,
  direction: 'inbound',
  sent_at: new Date(AGORA.getTime() - minutosAtras * 60_000).toISOString(),
  ...extra,
});
const AUDIO = { media_mime: 'audio/ogg; codecs=opus', media_storage_path: 'org/conv/a.ogg', type: 'audio' };

describe('depoimento coletado', () => {
  it('lê a marca e tira do texto', () => {
    const corpo = 'Que alegria, meu bem! Obrigada por gravar.\n[[DEPOIMENTO: trabalho | foi promovida a gerente depois do trabalho]]';
    expect(marcaDeDepoimento(corpo)).toEqual({ assunto: 'trabalho', resumo: 'foi promovida a gerente depois do trabalho' });
    expect(semAMarcaDeDepoimento(corpo)).toBe('Que alegria, meu bem! Obrigada por gravar.');
  });

  it('assunto fora da lista vira outro; resumo vazio não é marca', () => {
    expect(marcaDeDepoimento('[[DEPOIMENTO: sorte | ganhou na rifa]]')?.assunto).toBe('outro');
    expect(marcaDeDepoimento('[[DEPOIMENTO: amor | ]]')).toBeNull();
  });

  it('áudio recente + "pode sim" = confere', () => {
    const c = conferirDepoimento([fala('a', 5, AUDIO), fala('t', 3, { body: 'pode sim, pode mostrar' })], AGORA);
    expect(c).toMatchObject({ ok: true, audio: { id: 'a' }, autorizacao: { id: 't' } });
  });

  it('sem autorização, ou com "não", não grava', () => {
    expect(conferirDepoimento([fala('a', 5, AUDIO), fala('t', 3, { body: 'prefiro que não' })], AGORA).ok).toBe(false);
    expect(conferirDepoimento([fala('a', 5, AUDIO)], AGORA).ok).toBe(false);
  });

  it('áudio antigo ou da agente não conta', () => {
    expect(conferirDepoimento([fala('a', 60 * 8, AUDIO), fala('t', 3, { body: 'sim' })], AGORA).ok).toBe(false);
    expect(conferirDepoimento([{ ...fala('a', 5, AUDIO), direction: 'outbound' }, fala('t', 3, { body: 'sim' })], AGORA).ok).toBe(false);
  });

  it('destino e descrição', () => {
    expect(destinoDoDepoimento('org', 'msg')).toBe('org/provas/coletados/msg.ogg');
    expect(descricaoDoDepoimento({ assunto: 'amor', resumo: 'cliente conta que ele voltou' })).toBe('(amor) cliente conta que ele voltou');
  });
});
