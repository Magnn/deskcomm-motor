import { describe, expect, it } from 'vitest';

import { chaveDoBalao, mesmaFrase, semBaloesJaEnviados } from './balao-ja-enviado';

const A = 'É exatamente por isso que tudo o que você tentou até hoje não funcionou. Segurar o choro não mexe na raiz.';
const B = 'O que as cartas mostram no meio desse caminho é um nó de silêncio e orgulho, e ele está na raiz.';
const NOVO = 'Ficou alguma dúvida sobre o que as três cartas mostraram pra você, meu bem? Me conta com calma.';

describe('semBaloesJaEnviados', () => {
  it('⭐ a retomada que refaz a etapa inteira não sai: tudo já foi enviado', () => {
    const r = semBaloesJaEnviados(`${A}\n\n${B}`, [A, B]);
    expect(r).toEqual({ corpo: '', retirados: 2 });
  });

  it('balão repetido sai e o novo segue', () => {
    const r = semBaloesJaEnviados(`${A}\n\n${NOVO}`, [A]);
    expect(r).toEqual({ corpo: NOVO, retirados: 1 });
  });

  it('⭐ o mesmo balão duas vezes dentro da mesma resposta sai uma vez só', () => {
    const r = semBaloesJaEnviados(`${A}\n\n${NOVO}\n\n${A}`, []);
    expect(r).toEqual({ corpo: `${A}\n\n${NOVO}`, retirados: 1 });
  });

  it('diferença só de acento, maiúscula ou pontuação ainda é o mesmo balão', () => {
    const r = semBaloesJaEnviados(A.toUpperCase().replace(/\./g, '!'), [A]);
    expect(r.retirados).toBe(1);
    expect(chaveDoBalao('Olá,  MEU bem!')).toBe('ola meu bem');
  });

  it('frase curta e link nunca são barrados: repetir "sim" ou reenviar o link é conversa normal', () => {
    const link = 'https://pay.exemplo.com/abc_1132655?utm_source=whatsapp&cliente=um-parametro-bem-comprido-mesmo';
    const r = semBaloesJaEnviados(`Conseguiu abrir o link?\n\n${link}`, ['Conseguiu abrir o link?', link]);
    expect(r).toEqual({ corpo: `Conseguiu abrir o link?\n\n${link}`, retirados: 0 });
  });

  it('mensagem anterior com vários balões é comparada balão a balão', () => {
    const r = semBaloesJaEnviados(B, [`${A}\n\n${B}`]);
    expect(r).toEqual({ corpo: '', retirados: 1 });
  });

  it('sem histórico, o corpo segue igual', () => {
    expect(semBaloesJaEnviados(`${A}\n\n${B}`, [])).toEqual({ corpo: `${A}\n\n${B}`, retirados: 0 });
  });
});

describe('a frase quase igual (14/12/2026)', () => {
  const DATA = 'Na quarta de manhã eu te procuro, como combinamos.';

  it('⭐ a data combinada repetida com uma palavra trocada não sai de novo', () => {
    const r = semBaloesJaEnviados('Na quarta de manhã eu te procuro, como a gente combinou.', [DATA]);
    expect(r).toEqual({ corpo: '', retirados: 1 });
  });

  it('⭐ no começo de um balão maior, só a frase repetida sai; o resto segue', () => {
    const r = semBaloesJaEnviados(
      'Na sexta eu te chamo pra gente acertar a *Oração dos Sonhos*, como combinamos. Até lá, o que ele faz não decide o seu dia.',
      ['Na sexta eu te chamo pra acertar a *Oração dos Sonhos*. Até lá, cuida de você.'],
    );
    expect(r).toEqual({ corpo: 'Até lá, o que ele faz não decide o seu dia.', retirados: 1 });
  });

  it('a mesma frase duas vezes no mesmo corpo sai uma vez', () => {
    const r = semBaloesJaEnviados(`${DATA}\n\nVai com Deus. ${DATA}`, []);
    expect(r).toEqual({ corpo: `${DATA}\n\nVai com Deus.`, retirados: 1 });
  });

  it('frase curta e assunto parecido com sentido novo seguem livres', () => {
    const enviados = ['Prefere no Pix ou no cartão?', 'Você não precisa segurar o choro nem dar conta de tudo agora.'];
    const corpo = 'Prefere no Pix ou no cartão?\n\nChora, Elaine. Eu tô aqui e você não precisa segurar nada.';
    expect(semBaloesJaEnviados(corpo, enviados)).toEqual({ corpo, retirados: 0 });
  });

  it('balão com link segue inteiro, mesmo com frase repetida', () => {
    const corpo = 'Na quarta de manhã eu te procuro, como combinamos: https://pay.exemplo.com/x';
    expect(semBaloesJaEnviados(corpo, [DATA])).toEqual({ corpo, retirados: 0 });
  });

  it('mesmaFrase: precisa de 6 palavras na menor', () => {
    expect(mesmaFrase(new Set(['tô', 'aqui']), new Set(['tô', 'aqui', 'com', 'você']))).toBe(false);
  });
});
