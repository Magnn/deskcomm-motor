/**
 * O limite da conversa gratuita: quem ouviu a oferta e não comprou tem um número de respostas de graça.
 *
 * As direções que importam: cortar o atendimento sem fim; NUNCA cortar a venda acontecendo (rodada que fala
 * de pagar); e NUNCA cortar quem dá sinal de risco.
 */
import { describe, expect, it } from 'vitest';

import { blocoDaConversaGratuitaEsgotada, blocoDaHoraDeCobrar, cobrancaFeita, conversaGratuitaEncerrada, conversaGratuitaEsgotada, despedidaQuePergunta, falasDesde, franquiaDeQuemComprouPouco, pausaDepoisDoNao } from './conversa-gratuita';

const m = (direction: 'inbound' | 'outbound', body: string) => ({ direction, body });
const OFERTA = m('outbound', 'O seu trabalho completo é R$ 130, uma vez só.');
const AG = m('outbound', 'Eu sei, meu bem. Me conta mais.');

describe('conversaGratuitaEsgotada', () => {
  it('⭐ o caso medido: depois da oferta ela só desabafa, e a terceira rodada passa do limite de duas', () => {
    const conversa = [OFERTA, m('inbound', 'Faria tantas coisas'), AG, m('inbound', 'Montaria na moto e andaria livre'), AG, m('inbound', 'Eu pensava em alguém')];
    expect(conversaGratuitaEsgotada(conversa, 2)).toBe(true);
    expect(conversaGratuitaEsgotada(conversa.slice(0, 4), 2)).toBe(false);
    expect(conversaGratuitaEsgotada(conversa, 3)).toBe(false);
  });

  it('⭐ a rodada que fala de pagar nunca é limitada: é a venda acontecendo', () => {
    const base = [OFERTA, m('inbound', 'ele sumiu'), AG, m('inbound', 'tô triste'), AG];
    for (const fala of ['quanto fica a pergunta?', 'quero', 'tenho 50', 'posso pagar dia 15', 'como eu faço o pix', 'manda o link', 'isso funciona mesmo?', 'já fui enganada', 'tem garantia']) {
      expect(conversaGratuitaEsgotada([...base, m('inbound', fala)], 2), fala).toBe(false);
    }
  });

  it('⭐ sinal de risco desliga o limite: o cuidado vem antes da cobrança', () => {
    const base = [OFERTA, m('inbound', 'ele sumiu'), AG, m('inbound', 'tô triste'), AG];
    expect(conversaGratuitaEsgotada([...base, m('inbound', 'não quero mais viver assim')], 2)).toBe(false);
    expect(conversaGratuitaEsgotada([...base, m('inbound', 'ele me bateu ontem')], 2)).toBe(false);
  });

  it('rodadas comerciais anteriores não gastam a conversa gratuita', () => {
    const conversa = [OFERTA, m('inbound', 'não tenho esse valor'), AG, m('inbound', 'só dia 20'), AG, m('inbound', 'ele vai gostar de mim?')];
    expect(conversaGratuitaEsgotada(conversa, 2)).toBe(false);
  });

  it('antes da oferta, sem limite configurado e sem mensagem nova, a regra não vale', () => {
    expect(conversaGratuitaEsgotada([m('outbound', 'CARTA 1: O Sol'), m('inbound', 'sim'), AG, m('inbound', 'sim'), AG, m('inbound', 'sim')], 1)).toBe(false);
    const conversa = [OFERTA, m('inbound', 'oi'), AG, m('inbound', 'saudade'), AG, m('inbound', 'tô mal')];
    expect(conversaGratuitaEsgotada(conversa, undefined)).toBe(false);
    expect(conversaGratuitaEsgotada(conversa, 0)).toBe(false);
    expect(conversaGratuitaEsgotada([...conversa, AG], 2)).toBe(false);
  });
});

describe('conversaGratuitaEncerrada — silêncio até o pagamento (decisão do dono, 09/12/2026)', () => {
  it('⭐ no limite vai a despedida; na rodada seguinte que não é de compra, silêncio', () => {
    const conversa = [OFERTA, m('inbound', 'ele sumiu'), AG, m('inbound', 'tô triste'), AG, m('inbound', 'saudade dele')];
    expect(conversaGratuitaEsgotada(conversa, 2)).toBe(true);
    expect(conversaGratuitaEncerrada(conversa, 2)).toBe(false); // a despedida sai neste turno
    const depois = [...conversa, m('outbound', 'Daqui pra frente o meu acompanhamento é de quem começa o trabalho.'), m('inbound', 'e ele volta?')];
    expect(conversaGratuitaEncerrada(depois, 2)).toBe(true);
  });

  it('⭐ 18/12: depois do limite, um retorno nosso que perguntou recebe resposta (a despedida), nunca silêncio', () => {
    const conversa = [OFERTA, m('inbound', 'ele sumiu'), AG, m('inbound', 'tô triste'), AG, m('inbound', 'saudade dele')];
    const despedida = m('outbound', 'Daqui pra frente o meu acompanhamento é de quem começa o trabalho.');
    const retorno = m('outbound', 'Bom dia, minha mana. O remédio deu certo e o peito está mais tranquilo hoje?');
    expect(conversaGratuitaEncerrada([...conversa, despedida, m('inbound', 'tô bem'), retorno, m('inbound', 'Sim')], 2)).toBe(false);
    expect(conversaGratuitaEncerrada([...conversa, despedida, m('inbound', 'tô bem'), m('outbound', 'Fica bem, meu bem? 🙏'), m('inbound', 'Sim')], 2)).toBe(false);
    expect(conversaGratuitaEncerrada([...conversa, despedida, m('inbound', 'e ele volta?')], 2)).toBe(true);
  });

  it('⭐ falar de pagar reabre a conversa, e o risco nunca fica sem resposta', () => {
    const base = [OFERTA, m('inbound', 'ele sumiu'), AG, m('inbound', 'tô triste'), AG, m('inbound', 'saudade'), AG];
    expect(conversaGratuitaEncerrada([...base, m('inbound', 'quanto fica a entrada?')], 2)).toBe(false);
    expect(conversaGratuitaEncerrada([...base, m('inbound', 'mandei o comprovante')], 2)).toBe(false);
    expect(conversaGratuitaEncerrada([...base, m('inbound', 'quero morrer')], 2)).toBe(false);
  });
});

describe('primeiro a cobrança (decisão do dono, 11/12/2026)', () => {
  const CHAVE = m('outbound', 'Pode mandar a entrada nesta chave:\n69999990000');
  const desabafo = [m('inbound', 'ele sumiu'), AG, m('inbound', 'tô triste'), AG, m('inbound', 'saudade'), AG, m('inbound', 'e ele volta?')];

  it('⭐ o caso medido: só ouviu o valor, nunca recebeu a chave — não cala, cobra', () => {
    const conversa = [OFERTA, ...desabafo];
    expect(cobrancaFeita(conversa)).toBe(false);
    expect(conversaGratuitaEsgotada(conversa, 2)).toBe(true); // pelo valor: hora de cobrar
    expect(conversaGratuitaEncerrada(conversa, 2, 'cobranca')).toBe(false);
    expect(blocoDaHoraDeCobrar(true, ['o trabalho'])).toMatch(/chave Pix/);
    expect(blocoDaHoraDeCobrar(false, ['o trabalho'])).toBe('');
  });

  it('⭐ depois da chave, quem enrola passa do limite e fica sem resposta', () => {
    const conversa = [OFERTA, m('inbound', 'nossa que lindo'), AG, CHAVE, ...desabafo];
    expect(cobrancaFeita(conversa)).toBe(true);
    expect(conversaGratuitaEncerrada(conversa, 2, 'cobranca')).toBe(true);
    // a conversa antes da chave não conta
    expect(conversaGratuitaEncerrada([OFERTA, ...desabafo.slice(0, 4), CHAVE, m('inbound', 'saudade')], 2, 'cobranca')).toBe(false);
  });

  it('⭐ quem diz o dia de pagar não é calada', () => {
    const base = [OFERTA, CHAVE, m('inbound', 'ele sumiu'), AG, m('inbound', 'tô triste'), AG, m('inbound', 'saudade'), AG];
    for (const fala of ['pago na sexta', 'amanhã eu faço', 'semana que vem', 'quando eu receber', 'fim do mês te mando']) {
      expect(conversaGratuitaEncerrada([...base, m('inbound', fala)], 2, 'cobranca'), fala).toBe(false);
    }
  });
});

describe('blocoDaConversaGratuitaEsgotada', () => {
  it('é a despedida até o pagamento: uma mensagem, sem pergunta, com a entrada aberta', () => {
    expect(blocoDaConversaGratuitaEsgotada(false, [])).toBe('');
    const bloco = blocoDaConversaGratuitaEsgotada(true, ['o trabalho', 'Pergunta nova']);
    expect(bloco).toContain('UMA mensagem só');
    expect(bloco).toContain('o trabalho, Pergunta nova');
    expect(bloco).toContain('o que cabe pra ela hoje de entrada');
    expect(bloco).toContain('NÃO termine em pergunta');
  });

  it('sem relógio: valor dito hoje não segura a oferta; só o não ou o sem dinheiro, por 24 h', () => {
    const agora = new Date('2026-11-02T12:00:00Z');
    const oferta = { direction: 'outbound', body: 'O trabalho é R$ 130.', sent_at: '2026-11-02T08:00:00Z' };
    expect(pausaDepoisDoNao([oferta, { direction: 'inbound', body: 'e ele, volta?', sent_at: '2026-11-02T11:00:00Z' }], agora)).toBe(false);
    expect(pausaDepoisDoNao([oferta, { direction: 'inbound', body: 'tô sem dinheiro', sent_at: '2026-11-02T09:00:00Z' }], agora)).toBe(true);
    expect(pausaDepoisDoNao([oferta, { direction: 'inbound', body: 'tô sem dinheiro', sent_at: '2026-11-01T20:00:00Z' }], agora)).toBe(true);
    expect(pausaDepoisDoNao([oferta, { direction: 'inbound', body: 'tô sem dinheiro', sent_at: '2026-11-01T11:00:00Z' }], agora)).toBe(false);
  });
});

describe('resposta a uma pergunta de pagamento', () => {
  const rodada = (texto: string) => [m('inbound', texto), AG];
  const longa = [OFERTA, ...rodada('ele sumiu'), ...rodada('tô triste'), ...rodada('saudade'), ...rodada('não durmo')];
  const NOVA_OFERTA = m('outbound', 'Hoje eu consegui baixar o valor: de R$ 130 por R$ 60. Quer que eu te mande o Pix de R$ 60 agora?');

  it('⭐ o caso medido: "não sei ainda" depois de "quer o Pix?" é a venda acontecendo, não conversa gratuita', async () => {
    const { conversaGratuitaEsgotada } = await import('./conversa-gratuita');
    for (const fala of ['Não sei ainda', 'Tudo bem', 'Vai falar sobre hoje ainda']) {
      expect(conversaGratuitaEsgotada([...longa, NOVA_OFERTA, m('inbound', fala)], 2), fala).toBe(false);
    }
  });

  it('pergunta que não é de pagamento não reabre', async () => {
    const { conversaGratuitaEsgotada } = await import('./conversa-gratuita');
    const aviso = m('outbound', 'Pra eu seguir com você, preciso que escolha um caminho. Qual você prefere?');
    expect(conversaGratuitaEsgotada([...longa, aviso, m('inbound', 'queria desabafar')], 2)).toBe(true);
  });
});

describe('dúvida sobre a oferta é comercial', () => {
  it('⭐ casos medidos em 12/10: quem diz que está com dúvida, que não entendeu ou pede para esperar é atendido', async () => {
    const { conversaGratuitaEsgotada } = await import('./conversa-gratuita');
    const rodada = (texto: string) => [m('inbound', texto), AG];
    const longa = [OFERTA, ...rodada('ele sumiu'), ...rodada('tô triste'), ...rodada('saudade'), ...rodada('não durmo')];
    for (const fala of ['To com dúvida', 'Nao sei e que nao entendo', 'Vc pode espera', 'como funciona isso']) {
      expect(conversaGratuitaEsgotada([...longa, m('inbound', fala)], 2), fala).toBe(false);
    }
  });
});

describe('despedidaQuePergunta — a despedida até o pagamento não termina em pergunta (18/12/2026)', () => {
  it('⭐ o caso medido: no turno da despedida, conversa nova com pergunta é recusada', () => {
    const corpo = 'Que bom saber, minha mana. 🌙 E o seu pai, como passou a noite? Tomou o remédio direito?';
    expect(despedidaQuePergunta(corpo, true)).toMatch(/Envio recusado/);
    expect(despedidaQuePergunta(`${corpo} 🙏`, true)).toMatch(/Envio recusado/);
  });
  it('a despedida certa passa, e fora do turno da despedida nada muda', () => {
    expect(despedidaQuePergunta('Fico feliz, meu bem. Daqui pra frente meu acompanhamento é de quem começa o trabalho; quando quiser, me diz o que cabe hoje de entrada.', true)).toBeNull();
    expect(despedidaQuePergunta('E o seu pai, como passou a noite?', false)).toBeNull();
  });
});

describe('franquiaDeQuemComprouPouco — pagou R$ 27 não ganha conversa sem fim (18/12/2026)', () => {
  const agora = new Date('2026-12-18T12:00:00Z');
  const dias = (n: number) => new Date(agora.getTime() - n * 86_400_000);
  it('⭐ comprou só R$ 27 há 3 dias: a régua volta, contando desde a compra', () => {
    expect(franquiaDeQuemComprouPouco({ totalPagoCents: 2700, ultimaCompra: dias(3), precoPrincipalCents: 13000, agora })).toEqual(dias(3));
  });
  it('quem comprou o principal, quem comprou há menos de 48 h e quem nunca comprou ficam de fora', () => {
    expect(franquiaDeQuemComprouPouco({ totalPagoCents: 13000, ultimaCompra: dias(10), precoPrincipalCents: 13000, agora })).toBeNull();
    expect(franquiaDeQuemComprouPouco({ totalPagoCents: 2700, ultimaCompra: dias(1), precoPrincipalCents: 13000, agora })).toBeNull();
    expect(franquiaDeQuemComprouPouco({ totalPagoCents: 0, ultimaCompra: null, precoPrincipalCents: 13000, agora })).toBeNull();
  });
  it('falasDesde corta o que veio antes da compra', () => {
    const falas = [{ direction: 'outbound', body: 'R$ 27', sent_at: '2026-12-10T10:00:00-04:00' }, { direction: 'inbound', body: 'oi', sent_at: '2026-12-17T10:00:00-04:00' }];
    expect(falasDesde(falas, dias(3))).toHaveLength(1);
    expect(falasDesde(falas, null)).toHaveLength(2);
  });
});
