import { describe, expect, it } from 'vitest';

import { INSTRUCAO_DE_BALOES, medirContextoDoTurno, recusaSegundaResposta } from './dieta-de-contexto';
import { splitForSend } from './split-message';
import { temMarcaDeRelatorio } from '@/lib/preco/relatorio-pronto';

describe('dieta de contexto', () => {
  it('pede a resposta inteira numa chamada só, com balões em parágrafos', () => {
    expect(INSTRUCAO_DE_BALOES).toMatch(/única chamada de send_message/);
    expect(INSTRUCAO_DE_BALOES).toMatch(/linha em branco/);
  });

  it('o corpo único com parágrafos vira os balões que o modelo escreveu', () => {
    const corpo = 'Vilson, eu te ouço.\n\nO trabalho firma o seu nome e o da Isabel no altar.\n\nQuer começar hoje?';
    expect(splitForSend(corpo, true, 600)).toEqual([
      'Vilson, eu te ouço.',
      'O trabalho firma o seu nome e o da Isabel no altar.',
      'Quer começar hoje?',
    ]);
  });

  it('mede cada parte sem contar o roteiro duas vezes', () => {
    const m = medirContextoDoTurno({
      residente: 'P'.repeat(100) + 'R'.repeat(700),
      roteiro: 'R'.repeat(700),
      sistemaDoTurno: 'P'.repeat(100) + 'R'.repeat(700) + 'B'.repeat(200),
      contexto: 'C'.repeat(300),
      sufixos: 'S'.repeat(50),
      ferramentas: 12,
    });
    expect(m).toMatchObject({
      total_chars: 1350,
      roteiro_chars: 700,
      residente_sem_roteiro_chars: 100,
      blocos_do_turno_chars: 200,
      contexto_chars: 300,
      sufixos_chars: 50,
    });
  });
});

describe('uma resposta por turno', () => {
  it('a segunda resposta do turno é recusada; as fotos de um produto passam', () => {
    expect(recusaSegundaResposta(false, undefined)).toBe(false);
    expect(recusaSegundaResposta(true, undefined)).toBe(true);
    expect(recusaSegundaResposta(true, 'kit-vela')).toBe(false);
  });
});

describe('a cobrança nunca é barrada pela resposta única (02/12/2026)', () => {
  it('segunda chamada com a cobrança passa; sem cobrança segue recusada', () => {
    expect(recusaSegundaResposta(true, undefined, true)).toBe(false);
    expect(recusaSegundaResposta(true, undefined, false)).toBe(true);
  });
});

describe('a entrega do relatório pago nunca é barrada pela resposta única (03/12/2026)', () => {
  it('a marca do relatório conta como entrega e passa', () => {
    const corpo = 'Aqui está o seu Código da Conexão. [[RELATORIO: Sinastria Amorosa | Marlene | 25/10/1975 | Bruno | 09/02/1981]]';
    expect(temMarcaDeRelatorio(corpo)).toBe(true);
    expect(recusaSegundaResposta(true, undefined, temMarcaDeRelatorio(corpo))).toBe(false);
    expect(recusaSegundaResposta(true, undefined, temMarcaDeRelatorio('Me dá um minutinho.'))).toBe(true);
  });
});
