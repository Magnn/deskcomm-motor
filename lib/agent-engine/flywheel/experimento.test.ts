import { describe, expect, it } from 'vitest';

import { REGRA_DO_EXPERIMENTO as R, avaliar, bracoDoContato, probDesafianteMelhor, versaoDoExperimento } from './experimento';

/** n contatos, uma fração deles comprou `valor` centavos, o resto zero. */
const braco = (n: number, compraram: number, valor: number) =>
  Array.from({ length: n }, (_, i) => (i < compraram ? valor : 0));

describe('bracoDoContato', () => {
  it('é fixo por contato e divide perto de meio a meio', () => {
    const exp = '7b0c3f5e-1111-4222-8333-944455556666';
    expect(bracoDoContato(exp, 'c-1')).toBe(bracoDoContato(exp, 'c-1'));
    const desafiantes = Array.from({ length: 2000 }, (_, i) => bracoDoContato(exp, `contato-${i}`)).filter((b) => b === 'challenger').length;
    expect(desafiantes).toBeGreaterThan(900);
    expect(desafiantes).toBeLessThan(1100);
  });
});

describe('probDesafianteMelhor', () => {
  it('perto de 1 quando a desafiante vende muito mais, perto de 0 quando vende muito menos', () => {
    expect(probDesafianteMelhor(braco(150, 8, 13000), braco(150, 25, 13000))).toBeGreaterThan(0.95);
    expect(probDesafianteMelhor(braco(150, 25, 13000), braco(150, 8, 13000))).toBeLessThan(0.05);
  });
  it('é determinística', () => {
    const c = braco(130, 10, 9000), d = braco(130, 13, 9000);
    expect(probDesafianteMelhor(c, d)).toBe(probDesafianteMelhor(c, d));
  });
});

describe('avaliar', () => {
  it('segue com amostra pequena, mesmo com diferença grande', () => {
    expect(avaliar(braco(30, 1, 13000), braco(30, 9, 13000), 2).decisao).toBe('seguir');
  });
  it('promove quando a desafiante ganha com confiança e há contatos suficientes', () => {
    const a = avaliar(braco(R.minimoPorBraco, 8, 13000), braco(R.minimoPorBraco, 24, 13000), 5);
    expect(a.decisao).toBe('promover');
    expect(a.media_desafiante).toBeGreaterThan(a.media_campea);
  });
  it('para cedo a desafiante que está perdendo dinheiro', () => {
    expect(avaliar(braco(R.minimoParaPararCedo, 12, 13000), braco(R.minimoParaPararCedo, 1, 13000), 3)).toMatchObject({
      decisao: 'descartar',
      motivo: 'desafiante_pior',
    });
  });
  it('empate no prazo fica com a versão no ar', () => {
    expect(avaliar(braco(200, 15, 9000), braco(200, 15, 9000), R.maximoDias)).toMatchObject({
      decisao: 'descartar',
      motivo: 'sem_decisao_no_prazo',
    });
  });
  it('empate antes do prazo segue medindo', () => {
    expect(avaliar(braco(200, 15, 9000), braco(200, 16, 9000), 4).decisao).toBe('seguir');
  });
});

describe('quem escreve de fora do Brasil fica fora do teste (16/12/2026)', () => {
  it('⭐ a escolha do braço exclui o número +DDI que não é +55, e sem experimento a versão é a publicada', async () => {
    const consultas: string[] = [];
    const db = { query: async (sql: string) => { consultas.push(sql); return { rows: [] }; } };
    expect(await versaoDoExperimento(db as never, { organizationId: 'o', agentId: 'a', contactId: 'c' })).toBeNull();
    expect(consultas[0]).toContain("not (coalesce(c.phone_number, '') like '+%' and coalesce(c.phone_number, '') not like '+55%')");
    expect(consultas).toHaveLength(1); // sem braço, nada é gravado
  });
});
