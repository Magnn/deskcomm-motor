/**
 * COBRANÇAS AVULSAS — a marca, o bloco, a troca pelo Pix e a trava de valor mínimo.
 *
 * O que não pode acontecer:
 *   1. a marca crua `[[PIX: …]]` chegar à pessoa (cobrança que não saiu, nome desconhecido, turno sem extras);
 *   2. o valor do extra ser vetado pelo piso do produto principal — era por isso que o agente não cobrava;
 *   3. liberar o extra abrir o piso: "faço o trabalho por R$ 20" continua vetado.
 */
import { describe, expect, it, vi } from "vitest";

import { pixDoExtraNoLugarDaMarca } from "@/lib/agent-engine/agent/pix-do-extra-no-envio";
import { ehCodigoDoPix, splitIntoBubbles } from "@/lib/agent-engine/agent/split-message";
import { decidePromise } from "@/lib/agent-engine/guardrails/promise/engine";
import { ErroDaStripe } from "@/lib/pagamentos/stripe";

import { tabelaDoTurno } from "./estado-da-negociacao";
import { avulsaOferecidaNoLugarDoLink, blocoDoQueJaComprou, cobrancaDeExtraNaoOfertado, elaPediuPerguntaNova, blocoDosExtras, blocoDosPagamentosDosExtras, catalogoDosExtras, pagamentosDosExtras, corpoComPixDoExtra, extrasDaConfig, marcaDeExtraNoCorpo, referenciaDoExtra, slugDoExtra } from "./extras";
import { pricingSchema, type Extra } from "./tipos";

const PERGUNTA = { name: "Pergunta nova", price_cents: 1500, when: "a pessoa pede outra pergunta depois da leitura gratuita." };
const ACOMPANHAMENTO = { name: "Acompanhamento próximo", price_cents: 2900, when: "a pessoa quer falar todos os dias sem ter comprado." };
const EXTRAS = [PERGUNTA, ACOMPANHAMENTO];
const CODIGO = "00020101021226740014br.gov.bcb.pix2552pix.exemplo.com/qr/v2/ABC5204000053039865802BR5925Empresa de Pagamentos6009SAO PAULO6304ABCD";

describe("a marca de cobrança", () => {
  it("o nome vira um identificador estável, sem acento nem espaço", () => {
    expect(slugDoExtra("Pergunta nova")).toBe("pergunta-nova");
    expect(slugDoExtra("  Acompanhamento Próximo! ")).toBe("acompanhamento-proximo");
  });

  it("⭐ reconhece a marca do extra, com a variação de escrita que o modelo faz", () => {
    expect(marcaDeExtraNoCorpo("Fica R$ 15.\n\n[[PIX: Pergunta nova]]", EXTRAS)).toMatchObject({ tipo: "uma", extra: PERGUNTA });
    expect(marcaDeExtraNoCorpo("[[ pix : pergunta NOVA ]]", EXTRAS)).toMatchObject({ tipo: "uma", extra: PERGUNTA });
    expect(marcaDeExtraNoCorpo("Me conta mais.", EXTRAS)).toEqual({ tipo: "nenhuma" });
  });

  it("nome desconhecido, duas marcas e turno sem extras são erro com o motivo", () => {
    expect(marcaDeExtraNoCorpo("[[PIX: Consulta]]", EXTRAS).tipo).toBe("invalida");
    expect(marcaDeExtraNoCorpo("[[PIX: Pergunta nova]]\n\n[[PIX: Acompanhamento próximo]]", EXTRAS).tipo).toBe("invalida");
    expect(marcaDeExtraNoCorpo("[[PIX: Pergunta nova]]", []).tipo).toBe("invalida");
  });

  it("a troca põe a instrução com o valor e o código sozinho, e o código sai num balão só", () => {
    const corpo = "A pergunta nova fica R$ 15.\n\n[[PIX: Pergunta nova]]\n\nConseguiu copiar o código?";
    const marca = marcaDeExtraNoCorpo(corpo, EXTRAS);
    if (marca.tipo !== "uma") throw new Error("era para achar a marca");
    const trocado = corpoComPixDoExtra(corpo, marca, CODIGO);
    expect(trocado).not.toContain("[[");
    expect(trocado).toContain("*R$ 15*");
    const baloes = splitIntoBubbles(trocado, 300);
    expect(baloes.filter(ehCodigoDoPix)).toEqual([CODIGO]);
    expect(baloes.at(-1)).toBe("Conseguiu copiar o código?");
  });

  it("a referência é a mesma na mesma hora e muda com o extra", () => {
    const a = referenciaDoExtra("c", PERGUNTA, new Date("2026-10-12T12:05:00Z"));
    expect(referenciaDoExtra("c", PERGUNTA, new Date("2026-10-12T12:55:00Z"))).toBe(a);
    expect(referenciaDoExtra("c", ACOMPANHAMENTO, new Date("2026-10-12T12:05:00Z"))).not.toBe(a);
  });
});

describe("blocoDosExtras", () => {
  it("lista cada cobrança com valor, quando cobrar e a marca; sem extras não há bloco", () => {
    const bloco = blocoDosExtras(EXTRAS);
    expect(bloco).toContain("*Pergunta nova* — R$ 15");
    expect(bloco).toContain("[[PIX: Pergunta nova]]");
    expect(bloco).toContain("NÃO atenda de graça");
    expect(bloco).not.toContain("PAGAMENTO CONFIRMADO PELO SISTEMA");
    expect(blocoDosExtras([])).toBe("");
  });

  it("⭐ o pagamento recente vira a ordem de entregar o que foi pago, sem cobrar de novo", () => {
    const bloco = blocoDosExtras(EXTRAS, [{ slug: "pergunta-nova", hora: "14:32" }]);
    expect(bloco).toContain("PAGAMENTO CONFIRMADO PELO SISTEMA: ela pagou *Pergunta nova* às 14:32");
    expect(blocoDosExtras(EXTRAS, [{ slug: "outro", hora: "14:32" }])).not.toContain("PAGAMENTO CONFIRMADO PELO SISTEMA");
  });

  it("configuração desligada não cobra nada à parte", () => {
    expect(extrasDaConfig(pricingSchema.parse({ enabled: false, list_price_cents: 13000, extras: EXTRAS }))).toEqual([]);
    expect(extrasDaConfig(pricingSchema.parse({ enabled: true, list_price_cents: 13000, extras: EXTRAS }))).toHaveLength(2);
  });
});

describe("pixDoExtraNoLugarDaMarca", () => {
  const base = {
    extras: EXTRAS,
    organizationId: "org",
    contactId: "contato",
    conversationId: "conversa",
    supabase: {} as never,
    log: { info: vi.fn(), warn: vi.fn() },
    lerConexao: async () => ({ id: "c", organizationId: "org", chave: "sk_x", segredoDoAviso: "w" }),
    agora: new Date("2026-10-12T12:00:00Z"),
    // Sem isto o teste bateria na rede: o link de cartão sai junto com o Pix.
    criarLink: async (_c: unknown, _p: unknown) => ({ id: "plink_1", url: "https://buy.exemplo.com/cartao" }),
  };
  const semLink = async () => {
    throw new ErroDaStripe("indisponivel", "x");
  };
  const pix = { id: "pi_1", copiaECola: CODIGO, qrPng: null, expiraEm: null };

  it("⭐ cria o Pix do valor do extra, com `extra` nos metadados, e troca a marca", async () => {
    const criarPix = vi.fn(async (_c: unknown, _p: unknown) => pix);
    const saida = await pixDoExtraNoLugarDaMarca({ ...base, corpo: "Fica R$ 15.\n\n[[PIX: Pergunta nova]]", criarPix });
    expect("corpo" in saida && saida.corpo).toContain(CODIGO);
    expect(criarPix.mock.calls[0]![1]).toMatchObject({
      valorCentavos: 1500,
      metadados: { contact_id: "contato", organization_id: "org", extra: "pergunta-nova", produto: "Pergunta nova" },
    });
  });

  it("⭐ o link de cartão vai junto com o Pix, com os mesmos metadados; sem Pix, vai só o cartão", async () => {
    const criarLink = vi.fn(async (_c: unknown, _p: unknown) => ({ id: "plink_1", url: "https://buy.exemplo.com/cartao" }));
    const juntos = await pixDoExtraNoLugarDaMarca({ ...base, corpo: "[[PIX: Pergunta nova]]", criarPix: async () => pix, criarLink });
    const corpo = "corpo" in juntos ? juntos.corpo : "";
    expect(corpo).toContain(CODIGO);
    expect(corpo).toContain("Se preferir pagar no cartão, é por este link: https://buy.exemplo.com/cartao");
    expect(criarLink.mock.calls[0]![1]).toMatchObject({ valorCentavos: 1500, moeda: "BRL", metadados: { extra: "pergunta-nova", contact_id: "contato" } });
    const soCartao = await pixDoExtraNoLugarDaMarca({ ...base, corpo: "[[PIX: Pergunta nova]]", criarPix: semLink, criarLink });
    expect("corpo" in soCartao && soCartao.corpo).toContain("Pra pagar no cartão de crédito, valor *R$ 15*");
    expect("corpo" in soCartao && soCartao.corpo).not.toContain("[[");
  });

  it("⭐ várias perguntas num Pix só: [[PIX: Pergunta nova x3]] cobra 3 vezes o valor, com a quantidade nos metadados", async () => {
    const criarPix = vi.fn(async (_c: unknown, _p: unknown) => pix);
    const criarLink = vi.fn(async (_c: unknown, _p: unknown) => ({ id: "plink_1", url: "https://buy.exemplo.com/cartao" }));
    const saida = await pixDoExtraNoLugarDaMarca({ ...base, corpo: "Anotei as três.\n\n[[PIX: Pergunta nova x3]]", criarPix, criarLink });
    const corpo = "corpo" in saida ? saida.corpo : "";
    expect(corpo).toContain("*R$ 45 (3× Pergunta nova)*"); expect(corpo).toContain("Pix Copia e Cola");
    expect(corpo).not.toContain("[[");
    expect(criarPix.mock.calls[0]![1]).toMatchObject({
      valorCentavos: 4500,
      descricao: "3× Pergunta nova",
      metadados: { extra: "pergunta-nova", quantidade: "3" },
    });
    expect(criarLink.mock.calls[0]![1]).toMatchObject({ valorCentavos: 4500, metadados: { quantidade: "3" } });
    // Uma unidade continua sem `quantidade`: o aviso de pagamento lê a ausência como uma.
    const uma = vi.fn(async (_c: unknown, _p: unknown) => pix);
    await pixDoExtraNoLugarDaMarca({ ...base, corpo: "[[PIX: Pergunta nova x1]]", criarPix: uma });
    expect((uma.mock.calls[0]![1] as { metadados: Record<string, string> }).metadados.quantidade).toBeUndefined();
  });

  it("a quantidade tem teto e não vale para cobrança de período", async () => {
    const onze = await pixDoExtraNoLugarDaMarca({ ...base, corpo: "[[PIX: Pergunta nova x11]]", criarPix: vi.fn() });
    const periodo = await pixDoExtraNoLugarDaMarca({
      ...base,
      extras: [{ ...ACOMPANHAMENTO, valid_days: 30 }],
      corpo: "[[PIX: Acompanhamento próximo x2]]",
      criarPix: vi.fn(),
    });
    expect("recusa" in onze && onze.recusa).toContain("de 1 a 10");
    expect("recusa" in periodo && periodo.recusa).toContain("não se cobra em quantidade");
  });

  it("sem marca, o corpo passa intacto e ninguém é chamado", async () => {
    const criarPix = vi.fn();
    expect(await pixDoExtraNoLugarDaMarca({ ...base, corpo: "Me conta mais.", criarPix })).toEqual({ corpo: "Me conta mais." });
    expect(criarPix).not.toHaveBeenCalled();
  });

  it("⭐ a marca crua nunca passa: provedor fora, sem conta, nome desconhecido e turno sem extras recusam o envio", async () => {
    const corpo = "[[PIX: Pergunta nova]]";
    const fora = await pixDoExtraNoLugarDaMarca({ ...base, corpo, criarLink: semLink, criarPix: async () => { throw new ErroDaStripe("indisponivel", "x"); } });
    const semConta = await pixDoExtraNoLugarDaMarca({ ...base, corpo, lerConexao: async () => null, criarPix: vi.fn() });
    const desconhecida = await pixDoExtraNoLugarDaMarca({ ...base, corpo: "[[PIX: Consulta]]", criarPix: vi.fn() });
    const semExtras = await pixDoExtraNoLugarDaMarca({ ...base, extras: [], corpo, criarPix: vi.fn() });
    for (const saida of [fora, semConta, desconhecida, semExtras]) expect("recusa" in saida).toBe(true);
  });
});

describe("a trava de valor mínimo com cobrança avulsa", () => {
  const tabela = tabelaDoTurno({ minPriceCents: 3500 }, 13000, undefined, [1500, 2900])!;

  it("⭐ o valor exato do extra passa, mesmo abaixo do piso do produto principal", () => {
    expect(decidePromise({ candidate: "A pergunta nova fica R$ 15.", table: tabela }).allow).toBe(true);
    expect(decidePromise({ candidate: "O acompanhamento é 29 reais.", table: tabela }).allow).toBe(true);
  });

  it("⭐ liberar o extra não abre o piso: outro valor baixo continua vetado", () => {
    expect(decidePromise({ candidate: "Faço o trabalho por R$ 20.", table: tabela }).allow).toBe(false);
    expect(decidePromise({ candidate: "Fica R$ 100.", table: tabela }).allow).toBe(false);
  });

  it("sem extras no turno, a tabela é a de sempre", () => {
    expect(tabelaDoTurno({ minPriceCents: 3500 }, 13000)).toEqual({ minPriceCents: 13000 });
    expect(decidePromise({ candidate: "Fica R$ 15.", table: { minPriceCents: 13000 } }).allow).toBe(false);
  });
});

describe("extra com período (acompanhamento de 30 dias)", () => {
  const MENSAL = { name: "Acompanhamento do mês", price_cents: 6000, when: "a pessoa quer acompanhamento.", valid_days: 30 };

  it("⭐ quem pagou há 12 dias segue ATIVO: atende sem cobrar de novo", async () => {
    const { blocoDosExtras: bloco, janelaDeLeituraDosExtras } = await import("./extras");
    const texto = bloco([PERGUNTA, MENSAL], [{ slug: "acompanhamento-do-mes", hora: "10:00", dia: "01/10", diasAtras: 12 }]);
    expect(texto).toContain("ATIVO: ela pagou *Acompanhamento do mês* em 01/10");
    expect(texto).toContain("SEM cobrar de novo");
    expect(janelaDeLeituraDosExtras([PERGUNTA, MENSAL])).toBe(30);
    expect(janelaDeLeituraDosExtras([PERGUNTA])).toBe(1);
  });

  it("⭐ o período acabou, ou a pergunta foi paga em outro dia: o pagamento não vale mais", async () => {
    const { blocoDosExtras: bloco } = await import("./extras");
    expect(bloco([MENSAL], [{ slug: "acompanhamento-do-mes", hora: "10:00", dia: "01/09", diasAtras: 30 }])).not.toContain("ATIVO");
    expect(bloco([PERGUNTA, MENSAL], [{ slug: "pergunta-nova", hora: "10:00", dia: "10/10", diasAtras: 2 }])).not.toContain("PAGAMENTO CONFIRMADO PELO SISTEMA");
  });
});

describe("várias unidades pagas", () => {
  it("⭐ o bloco ensina a cobrar tudo de uma vez e, pago, diz quantas entregar", () => {
    const antes = blocoDosExtras([PERGUNTA]);
    expect(antes).toContain("[[PIX: nome x3]]");
    expect(antes).toContain("Nunca cobre uma, responda, e cobre a próxima");
    const pago = blocoDosExtras([PERGUNTA], [{ slug: "pergunta-nova", hora: "10:00", minutosAtras: 3, quantidade: 3 }]);
    expect(pago).toContain("ela pagou *3× Pergunta nova* há 3 min. São 3: entregue as 3");
  });

  it("a referência de uma unidade não muda; a de várias é outra", () => {
    const agora = new Date("2026-10-20T12:00:00Z");
    const extra = { ...PERGUNTA };
    expect(referenciaDoExtra("c", extra, agora)).toBe(referenciaDoExtra("c", extra, agora, 1));
    expect(referenciaDoExtra("c", extra, agora, 3)).not.toBe(referenciaDoExtra("c", extra, agora));
    expect(marcaDeExtraNoCorpo("[[PIX: Pergunta nova × 2]]", [extra])).toMatchObject({ tipo: "uma", quantidade: 2 });
  });
});

describe('extra pago: confirmação firme e como entregar', () => {
  it('⭐ o caso medido: pagou e a agente disse que ia conferir. O bloco proíbe e diz como entregar', () => {
    const extras = [{ name: 'Sinastria Amorosa', price_cents: 3700, when: 'Quando ela pedir a sinastria.', delivery: 'Peça o nome e a data de nascimento dos dois.' }];
    const bloco = blocoDosExtras(extras, [{ slug: 'sinastria-amorosa', hora: '13:43', minutosAtras: 12 }]);
    expect(bloco).toContain('ela pagou *Sinastria Amorosa* há 12 min');
    expect(bloco).toContain('NÃO depende de comprovante');
    expect(bloco).toContain('COMO ENTREGAR *Sinastria Amorosa*: Peça o nome e a data de nascimento dos dois.');
    expect(blocoDosExtras(extras, [{ slug: 'sinastria-amorosa', hora: '13:43', minutosAtras: 0 }])).toContain('agora mesmo');
  });

  it('sem instrução de entrega, manda entregar o que foi pago', () => {
    const extras = [{ name: 'Pergunta nova', price_cents: 500, when: 'Quando ela fizer outra pergunta.' }];
    expect(blocoDosExtras(extras, [{ slug: 'pergunta-nova', hora: '10:00' }])).toContain('entregue o que ela pagou, completo');
  });
});


describe("conversaFalouDeExtra", () => {
  it("libera quando uma mensagem nossa citou a cobrança pelo nome (caso de 21/10)", async () => {
    const { conversaFalouDeExtra } = await import("./extras");
    const extras = [{ name: "Pergunta nova" }, { name: "Sinastria Amorosa" }];
    expect(conversaFalouDeExtra([{ direction: "outbound", body: "Essa é uma pergunta nova, sobre o Fernando." }], extras)).toBe(true);
    expect(conversaFalouDeExtra([{ direction: "inbound", body: "quero uma pergunta nova" }], extras)).toBe(false);
    expect(conversaFalouDeExtra([{ direction: "outbound", body: "CARTA 1: O Diabo" }], extras)).toBe(false);
  });
});

describe("o que ela já comprou (Fran, 20/11/2026)", () => {
  const SINASTRIA = { name: "Sinastria Amorosa", price_cents: 3700, when: "a pessoa quer entender a combinação dos dois." };
  it("lista a compra fora da validade e proíbe oferecer de novo como novidade", () => {
    const bloco = blocoDoQueJaComprou([PERGUNTA, SINASTRIA], [
      { slug: "sinastria-amorosa", dia: "13/11", vezes: 1 },
      { slug: "pergunta-nova", dia: "20/11", vezes: 2 },
    ]);
    expect(bloco).toContain("*Sinastria Amorosa*: comprou em 13/11");
    expect(bloco).toContain("*Pergunta nova*: comprou em 20/11 (2 vezes)");
    expect(bloco).toContain("NUNCA ofereça como novidade");
  });
  it("sem compra, ou só de cobrança que não está mais na config, não escreve nada", () => {
    expect(blocoDoQueJaComprou([PERGUNTA], [])).toBe("");
    expect(blocoDoQueJaComprou([PERGUNTA], [{ slug: "corte-de-lacos", dia: "01/11", vezes: 1 }])).toBe("");
  });
});

describe("elaPediuPerguntaNova", () => {
  const de = (body: string) => [{ direction: "inbound", body }];
  it("quem pergunta o valor de uma pergunta, ou quer outra, pediu a Pergunta", () => {
    expect(elaPediuPerguntaNova(de("amiga, qual o valor pra fazer mais pergunta?"))).toBe(true);
    expect(elaPediuPerguntaNova(de("Quanto custa uma pergunta?"))).toBe(true);
    expect(elaPediuPerguntaNova(de("queria fazer outra pergunta"))).toBe(true);
    expect(elaPediuPerguntaNova(de("a pergunta é quanto?"))).toBe(true);
  });
  it("conversa sobre pergunta que não é pedido não conta", () => {
    expect(elaPediuPerguntaNova(de("Posso fazer uma pergunta"))).toBe(false);
    expect(elaPediuPerguntaNova(de("No momento não mais perguntas só agradeço"))).toBe(false);
    expect(elaPediuPerguntaNova(de("Sempre pula minha pergunta"))).toBe(false);
    expect(elaPediuPerguntaNova([{ direction: "outbound", body: "Quer fazer outra pergunta?" }])).toBe(false);
  });
});

describe("cobrança de extra que a conversa não ofereceu (03/12/2026)", () => {
  const extras = [
    { name: "Prosperidade Completa", when: "x", price_cents: 29700 },
    { name: "Pergunta nova", when: "x", price_cents: 2700 },
  ] as unknown as Extra[];
  const nos = (body: string) => ({ direction: "outbound", body });
  const ela = (body: string) => ({ direction: "inbound", body });

  it("⭐ a entrada da Abertura da Prosperidade não vira o extra Prosperidade Completa", () => {
    const conversa = [nos("Aqui o seu trabalho completo, a *Abertura da Prosperidade*, é *R$ 130*."), ela("qual o pix p eu te mandar?")];
    expect(cobrancaDeExtraNaoOfertado("Claro, Ângela.\n[[PIX: Prosperidade Completa]]", extras, conversa)).toContain("nunca ofereceu");
  });
  it("passa quando o extra foi oferecido, ou quando ela pediu outra pergunta", () => {
    expect(cobrancaDeExtraNaoOfertado("[[PIX: Prosperidade Completa]]", extras, [nos("A *Prosperidade Completa* fica em R$ 297."), ela("quero")])).toBeNull();
    expect(cobrancaDeExtraNaoOfertado("[[PIX: Pergunta nova]]", extras, [ela("quanto é pra fazer outra pergunta?")])).toBeNull();
    expect(cobrancaDeExtraNaoOfertado("Sem marca nenhuma.", extras, [])).toBeNull();
  });
});

describe("o link do trabalho depois da oferta de uma avulsa (João, 20/12/2026)", () => {
  const mesa = { name: "Mesa Só da Pergunta", price_cents: 2700, when: "" } as Extra;
  const sinastria = { name: "Sinastria Amorosa", price_cents: 6700, when: "" } as Extra;
  const agora = new Date("2026-12-20T19:00:00Z");
  const out = (body: string, min: number) => ({ direction: "outbound", body, sent_at: new Date(agora.getTime() - min * 60_000).toISOString() });
  const base = { extras: [mesa, sinastria], linkCents: 13000, agora };
  it("⭐ a oferta da mesa por R$ 27 e o link de R$ 130 no balão seguinte: recusa e aponta a mesa", () => {
    const falas = [out("Se o trabalho não cabe agora, eu abro a mesa só pra uma pergunta sua, por *R$ 27*.", 4)];
    expect(avulsaOferecidaNoLugarDoLink({ ...base, corpo: "Combinado, João: a mesa abre só pra essa sua pergunta. https://pay.x/abertura", falas }))
      .toEqual({ valorCents: 2700, nomes: ["Mesa Só da Pergunta"] });
    expect(avulsaOferecidaNoLugarDoLink({ ...base, corpo: "Fica a mesa por *R$ 27*: https://pay.x/abertura", falas: [] })?.valorCents).toBe(2700);
  });
  it("o valor do link dito na mensagem, oferta velha ou valor que não é de avulsa passam", () => {
    const falas = [out("eu abro a mesa só pra uma pergunta sua, por *R$ 27*.", 4)];
    expect(avulsaOferecidaNoLugarDoLink({ ...base, corpo: "Então vamos no trabalho completo, *R$ 130*: https://pay.x/abertura", falas })).toBeNull();
    expect(avulsaOferecidaNoLugarDoLink({ ...base, corpo: "Combinado: https://pay.x/abertura", falas: [out("por *R$ 27*", 45)] })).toBeNull();
    expect(avulsaOferecidaNoLugarDoLink({ ...base, corpo: "Fica por *R$ 100*: https://pay.x/abertura", falas: [] })).toBeNull();
    expect(avulsaOferecidaNoLugarDoLink({ ...base, corpo: "Combinado: https://pay.x/abertura", falas: [] })).toBeNull();
  });
});

describe("o catálogo das avulsas vai para o cache (21/12/2026)", () => {
  const pago = [{ slug: "pergunta-nova", hora: "14:32", minutosAtras: 3 }];
  it("⭐ o catálogo não muda com o que a pessoa pagou; o pagamento fica na outra parte", () => {
    const catalogo = catalogoDosExtras(EXTRAS);
    expect(catalogo).toContain("COBRANÇAS À PARTE");
    expect(catalogo).not.toContain("PAGAMENTO CONFIRMADO PELO SISTEMA");
    expect(pagamentosDosExtras(EXTRAS, pago)).toContain("PAGAMENTO CONFIRMADO PELO SISTEMA");
    expect(pagamentosDosExtras(EXTRAS, [])).toBe("");
  });
  it("catálogo + pagamentos é exatamente o bloco de antes (nenhuma frase se perde na divisão)", () => {
    expect(blocoDosExtras(EXTRAS, pago)).toBe(`${catalogoDosExtras(EXTRAS)}\n${pagamentosDosExtras(EXTRAS, pago)}`);
    expect(blocoDosExtras(EXTRAS)).toBe(catalogoDosExtras(EXTRAS));
  });
  it("no bloco de preço, o pagamento vem com o cabeçalho que o liga ao catálogo", () => {
    expect(blocoDosPagamentosDosExtras("")).toBe("");
    expect(blocoDosPagamentosDosExtras(pagamentosDosExtras(EXTRAS, pago))).toMatch(/O QUE ESTA PESSOA PAGOU[\s\S]*PAGAMENTO CONFIRMADO/);
  });
});
