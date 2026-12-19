import { describe, expect, it } from 'vitest';

import { soReagiuSemPergunta } from './confirmacao-curta';

const i = (body: string) => ({ direction: 'inbound', body });
const o = (body: string) => ({ direction: 'outbound', body });

describe('soReagiuSemPergunta', () => {
  it('reação a despedida ou amém: não responde (caso Oraide, 19/12)', () => {
    expect(
      soReagiuSemPergunta([
        i('Nao estou podendo meu amor'),
        o('Fica tranquila que o seu lugar na mesa é guardado.'),
        o('Foi uma bênção falar com você. Deus te abençoe também.'),
        i('[reação: 🙏🏻 à mensagem "Foi uma bênção falar com você. Deus te abençoe também."]'),
      ]),
    ).toBe(true);
  });

  it('várias reações seguidas, com reações antigas no meio: não responde', () => {
    expect(
      soReagiuSemPergunta([
        i('Amém chuvas de bênçãos'),
        o('Amém, Oraide.'),
        i('[reação: 😢 à mensagem "Amém, Oraide."]'),
        o('Deus te abençoe.'),
        i('[reação: ❤️ à mensagem "Deus te abençoe."]'),
        i('[reação: 🙏🏻]'),
      ]),
    ).toBe(true);
  });

  it('reação a uma pergunta da agente é resposta: o turno roda', () => {
    expect(soReagiuSemPergunta([i('quero sim'), o('Posso te mandar a chave do Pix?'), i('[reação: 👍 à mensagem "Posso te mandar a chave do Pix?"]')])).toBe(false);
  });

  it('pergunta em qualquer balão desde a última mensagem dela também conta', () => {
    expect(soReagiuSemPergunta([i('ok'), o('Prefere no Pix ou no cartão?'), o('Te espero aqui.'), i('[reação: 👍]')])).toBe(false);
  });

  it('texto junto da reação: o turno roda', () => {
    expect(soReagiuSemPergunta([i('oi'), o('Boa noite.'), i('[reação: ❤️]'), i('obrigada, e o meu trabalho?')])).toBe(false);
  });

  it('sem fala da agente antes, ou a última mensagem é da agente: o turno roda', () => {
    expect(soReagiuSemPergunta([i('[reação: 👍]')])).toBe(false);
    expect(soReagiuSemPergunta([i('oi'), o('Boa noite.')])).toBe(false);
    expect(soReagiuSemPergunta([])).toBe(false);
  });
});
