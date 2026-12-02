import { describe, expect, it } from 'vitest';

import { adiaPeloSilencioCurto } from './drain';

const agora = new Date('2026-12-02T17:02:45Z');
const min = (n: number) => new Date(agora.getTime() + n * 60_000);

describe('pausa curta do humano adia o turno, não descarta (02/12/2026)', () => {
  it('pausa de 5 min em curso: adia', () => {
    expect(adiaPeloSilencioCurto(min(4), agora, agora)).toBe(true);
  });
  it('handoff (infinity, que o pg devolve como número), sem pausa ou pausa vencida: não adia', () => {
    expect(adiaPeloSilencioCurto(Infinity, agora, agora)).toBe(false);
    expect(adiaPeloSilencioCurto(null, agora, agora)).toBe(false);
    expect(adiaPeloSilencioCurto(min(-1), agora, agora)).toBe(false);
  });
  it('pausa longa ou evento velho de 1 h: não adia', () => {
    expect(adiaPeloSilencioCurto(min(30), agora, agora)).toBe(false);
    expect(adiaPeloSilencioCurto(min(4), agora, min(-61))).toBe(false);
  });
});
