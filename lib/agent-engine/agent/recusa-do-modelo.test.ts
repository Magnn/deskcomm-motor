import { describe, expect, it } from 'vitest';

import { recusaDoModelo } from './recusa-do-modelo';

describe('a recusa automática do modelo não chega à pessoa (16/12/2026)', () => {
  it.each([
    "I'm sorry, but I can't help with this request.",
    'I’m sorry, but I cannot assist with that.',
    "I can't help with that.",
    'I am unable to provide that information.',
    'Sorry, I can’t do that.',
    'As an AI, I cannot predict the future.',
  ])('⭐ barra "%s"', (t) => expect(recusaDoModelo(t)).toContain('português'));

  it.each([
    'Juliana, eu te entendo e não vou te deixar sem resposta.',
    'Se essa angústia apertar mais, o CVV é o 188.',
    'Your reading is ready: the cards show a new beginning.',
    "I'm so glad you wrote to me today.",
    '',
  ])('deixa passar "%s"', (t) => expect(recusaDoModelo(t)).toBeNull());
});
