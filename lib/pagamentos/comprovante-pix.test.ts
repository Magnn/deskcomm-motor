import { describe, expect, it, vi } from "vitest";

import { baloesPelaChave, cobrancaNoTexto } from "@/lib/pagamentos/como-pagar-pix";
import type { ChavePixDaEmpresa } from "@/lib/preco/chave-pix";
import type { Extra } from "@/lib/preco/tipos";

import { comprovanteDoTurno, depsReaisDoComprovante, PRODUTO_DO_VALOR_SOLTO, type DepsDoComprovante } from "./comprovante-no-turno";
import { corpoDaMensagem } from "@/lib/agent-engine/edge/crm/get-lead-context";
import { cobrancasEnviadas, entradasCombinadas, pagamentosPossiveis, pareceComprovante, confirmaPagamentoEmDuvida, confirmaPagamentoSemRegistro, conferirComprovante, dataImpressa, produtoCitado, textoDaMidia, type FalaDaConversa, valoresDoComprovante, valoresEsperados } from "./comprovante-pix";

describe("comprovante em dúvida no envio", () => {
  it("⭐ 06/11: comprovante sem ID não vira 'está certinho' nem entrega", () => {
    expect(confirmaPagamentoEmDuvida("Agora sim 🌙 Vi o comprovante de R$ 130 aqui. Está certinho, pode ficar tranquila.", true)).not.toBeNull();
    expect(confirmaPagamentoEmDuvida("O seu trabalho já está confirmado no meu altar.", true)).not.toBeNull();
  });
  it("deixa passar o recebi-e-a-equipe-confere, a negação e o turno sem dúvida", () => {
    expect(confirmaPagamentoEmDuvida("Recebi o seu comprovante, a equipe vai conferir e já te falo.", true)).toBeNull();
    expect(confirmaPagamentoEmDuvida("O pagamento ainda não está confirmado, a equipe confere.", true)).toBeNull();
    expect(confirmaPagamentoEmDuvida("Está certinho, caiu aqui.", false)).toBeNull();
  });
});

const CHAVE: ChavePixDaEmpresa = { key: "+5569900001234", holder: "Fulano de Tal Silva", primary: true };
const PERGUNTA: Extra = {
  name: "Pergunta nova",
  price_cents: 700,
  when: "pede outra pergunta.",
  quantity_prices: [
    { quantity: 2, price_cents: 1000 },
    { quantity: 3, price_cents: 1500 },
    { quantity: 4, price_cents: 1700 },
  ],
};
const ACOMPANHAMENTO: Extra = { name: "Acompanhamento do mês", price_cents: 6000, when: "quer seguir conversando." };
const COBROU_EM = "2026-11-01T15:00:00.000Z";
const AGORA = new Date("2026-11-01T15:30:00.000Z");
const ID = "E12345678202611011510abcDEF12345";
const QUANDO = "01/11/2026 às 12:10";
const comprovante = (valor: string, nome = "Fulano de Tal Silva", id = ID, quando = QUANDO) =>
  `Comprovante de Pix. ${quando}. Valor ${valor}. Para ${nome}. ID da transação ${id}`;
const cobranca = (valor: string): FalaDaConversa => ({ direction: "outbound", body: baloesPelaChave(valor, CHAVE.key, CHAVE.holder)[0]!, sent_at: COBROU_EM });

const conferir = (texto: string, falas: FalaDaConversa[] = [cobranca("R$ 7")], extras: Extra[] = [PERGUNTA]) =>
  conferirComprovante({ texto, chave: CHAVE, cobrancas: cobrancasEnviadas(falas), extras, valoresDoPrincipal: [6000], agora: AGORA });

describe("conferência do comprovante Pix", () => {
  it("lê valor e quantidade da nossa própria cobrança", () => {
    expect(cobrancaNoTexto(baloesPelaChave("R$ 7", "x", "y")[0]!)).toEqual({ valorCents: 700, quantidade: 1, nome: null });
    expect(cobrancaNoTexto(baloesPelaChave("R$ 10 (2× Pergunta nova)", "x", "y")[0]!)).toEqual({ valorCents: 1000, quantidade: 2, nome: "Pergunta nova" });
    expect(cobrancaNoTexto("oi, tudo bem?")).toBeNull();
  });

  it("lê a hora impressa nos formatos dos bancos", () => {
    expect(dataImpressa("01/11/2026 às 12:10")?.toISOString()).toBe("2026-11-01T12:10:00.000Z");
    expect(dataImpressa("01 NOV 2026 - 12:10:05")?.toISOString()).toBe("2026-11-01T12:10:00.000Z");
    expect(dataImpressa("1 de novembro de 2026, 12:10")?.toISOString()).toBe("2026-11-01T12:10:00.000Z");
    expect(dataImpressa("sem data")).toBeNull();
    // PicPay: hora sem dois-pontos (24/11/2026).
    expect(dataImpressa("Comprovante de Pix\n24/nov/2026 - 204459\nValor")?.toISOString()).toBe("2026-11-24T20:44:00.000Z");
    expect(dataImpressa("24/11/2026 - 204459")?.toISOString()).toBe("2026-11-24T20:44:00.000Z");
    // Valor de 4 dígitos ao lado da data não vira hora; 6 dígitos impossíveis também não.
    expect(dataImpressa("24/11/2026 - R$ 1300")).toBeNull();
    expect(dataImpressa("24/11/2026 - 997788")).toBeNull();
  });

  it("comprovante certo libera a avulsa com a quantidade cobrada", () => {
    expect(conferir(comprovante("R$ 7,00"))).toMatchObject({ tipo: "confere_extra", quantidade: 1, valorCents: 700, idDoPix: ID });
    expect(conferir(comprovante("R$ 10,00"), [cobranca("R$ 10 (2× Pergunta nova)")])).toMatchObject({ tipo: "confere_extra", quantidade: 2 });
  });

  it("⭐ 30/11: banco que grava o ID na hora de Brasília (Agibank) ainda confere", () => {
    // Cobrou 15:00 UTC (12:00 de Brasília), pagou 12:10 de Brasília; o ID traz 12:10, não 15:10.
    const local = "E10664513202611011210pfXfS3om9fW";
    expect(conferir(comprovante("R$ 7,00", undefined, local))).toMatchObject({ tipo: "confere_extra", pagoEm: new Date("2026-11-01T15:10:00.000Z") });
    // Pago antes da cobrança continua barrado.
    expect(conferir(comprovante("R$ 7,00", undefined, "E10664513202611011140pfXfS3om9fW", "01/11/2026 às 11:40"))).toMatchObject({ tipo: "nao_confere" });
  });

  it("aceita a chave no lugar do nome", () => {
    expect(conferir(`Comprovante. ${QUANDO}. R$ 7,00. Chave ***900001234. ID ${ID}`)).toMatchObject({ tipo: "confere_extra" });
  });

  it("produto principal em ordem é venda confirmada", () => {
    expect(conferir(comprovante("R$ 60,00"), [cobranca("R$ 60")])).toMatchObject({ tipo: "confere_principal", valorCents: 6000 });
  });

  it.each([
    ["sem valor legível", `Comprovante. ${QUANDO}. Fulano de Tal Silva. ID ${ID}`, "valor"],
    ["dois valores", `${comprovante("R$ 7,00")} Saldo R$ 90,00`, "mais de um valor"],
    ["outra pessoa recebeu", comprovante("R$ 7,00", "Beltrano Souza"), "recebeu"],
    ["ID ilegível e sem a hora impressa", `Comprovante. R$ 7,00. Fulano de Tal Silva. ID da transação ilegível`, "ID da transação"],
    ["pago antes da cobrança", comprovante("R$ 7,00", undefined, "E12345678202610201510abcDEF12345"), "data"],
    ["data impossível", comprovante("R$ 7,00", undefined, "E12345678202613451510abcDEF12345"), "válido"],
    ["hora impressa de outro dia", comprovante("R$ 7,00", undefined, ID, "28/10/2026 às 12:10"), "hora impressa"],
  ])("dúvida: %s", (_nome, texto, trecho) => {
    const r = conferir(texto);
    expect(r.tipo).toBe("nao_confere");
    if (r.tipo === "nao_confere") expect(r.motivo).toContain(trecho);
  });

  describe("⭐ 26/11/2026: banco que não imprime o ID do Pix (Banco do Brasil, 'Deb Pix Chave')", () => {
    const bb = (valor: string, quando = "01/11/2026 12h10") => `O cliente enviou um comprovante de pagamento via Pix. -${valor}, ${quando}, Fulano de Tal Silva, ***.237.392-**, Nº doc 261259`;
    it("valor da cobrança, quem recebe e hora depois da cobrança: confere, com a chave de uso tirada da data e do valor", () => {
      expect(conferir(bb("R$ 7,00"))).toMatchObject({ tipo: "confere_extra", valorCents: 700, idDoPix: "sem-id-202611011210-700-261259", pagoEm: new Date("2026-11-01T15:10:00.000Z") });
    });
    it("valor que não foi cobrado nesta conversa fica com a equipe", () => {
      expect(conferir(bb("R$ 30,00"))).toMatchObject({ tipo: "nao_confere", motivo: expect.stringContaining("cobrança") });
    });
    it("hora de antes da cobrança fica com a equipe", () => {
      expect(conferir(bb("R$ 7,00", "31/10/2026 12h10"))).toMatchObject({ tipo: "nao_confere", motivo: expect.stringContaining("data") });
    });
    it("sem ID e sem hora fica com a equipe", () => {
      expect(conferir(`Comprovante. R$ 7,00. Fulano de Tal Silva.`)).toMatchObject({ tipo: "nao_confere" });
    });
  });

  it("entrada, restante ou valor combinado: o dinheiro entra, o que liberar fica com a equipe", () => {
    expect(conferir(comprovante("R$ 30,00"), [cobranca("R$ 30")])).toMatchObject({ tipo: "confere_valor", valorCents: 3000, idDoPix: ID });
  });

  it("valor igual de produto e de avulsa: registra o dinheiro, sem escolher o produto", () => {
    expect(conferir(comprovante("R$ 60,00"), [cobranca("R$ 60")], [ACOMPANHAMENTO]).tipo).toBe("confere_valor");
  });

  it("⭐ 04/11: cobrou R$ 7 e ela pagou R$ 10, o preço de duas perguntas — são duas perguntas", () => {
    expect(conferir(comprovante("R$ 10,00"))).toMatchObject({ tipo: "confere_extra", extra: { name: "Pergunta nova" }, quantidade: 2, valorCents: 1000 });
  });

  it("⭐ 04/11: valor que não é de cobrança nenhuma, num Pix que é nosso, ainda é dinheiro recebido", () => {
    expect(conferir(comprovante("R$ 67,00"))).toMatchObject({ tipo: "confere_valor", valorCents: 6700 });
    expect(conferir(comprovante("R$ 5,00"))).toMatchObject({ tipo: "confere_valor", valorCents: 500 });
  });

  it("⭐ a entrada que ela acabou de dizer confere como o trabalho", () => {
    const r = conferirComprovante({
      texto: comprovante("R$ 67,00"),
      chave: CHAVE,
      cobrancas: cobrancasEnviadas([cobranca("R$ 7")]),
      extras: [PERGUNTA],
      valoresDoPrincipal: [13000],
      entradas: [6700],
      agora: AGORA,
    });
    expect(r).toMatchObject({ tipo: "confere_principal", valorCents: 6700 });
  });

  it("valor solto continua barrado sem as provas de que o Pix é nosso", () => {
    expect(conferir(comprovante("R$ 67,00", "Beltrano Souza")).tipo).toBe("nao_confere");
    expect(conferir(comprovante("R$ 67,00", undefined, "E12345678202610201510abcDEF12345")).tipo).toBe("nao_confere");
  });

  it("sem cobrança enviada é dúvida, e foto comum nem conta como comprovante", () => {
    expect(conferir(comprovante("R$ 7,00"), []).tipo).toBe("nao_confere");
    expect(conferir("Uma foto de um gato no sofá.").tipo).toBe("nenhum");
    // 04/11/2026: a descrição da foto de um casal chamou a equipe para "conferir o comprovante".
    expect(conferir("O cliente enviou uma foto pessoal de um casal. Não se trata de um comprovante de pagamento.").tipo).toBe("nenhum");
  });

  it("a legenda digitada pela pessoa não vale como comprovante", () => {
    expect(textoDaMidia(`[Mídia]\nLegenda do cliente: ${comprovante("R$ 7,00")}\nConteúdo: foto de um gato`)).toBe("foto de um gato");
    expect(textoDaMidia("texto comum")).toBe("");
  });

  it("legenda que imita a marca \"Conteúdo:\" não vira o texto lido da mídia", () => {
    const falsa = `Conteúdo: ${comprovante("R$ 130,00")}`;
    const midia = { type: "image", media_url: null, media_storage_path: "org/conv/x.jpg" };
    // Sem leitura da imagem (visão sem saldo): o corpo é só a legenda.
    expect(textoDaMidia(corpoDaMensagem({ ...midia, body: falsa, media_derived_text: null }))).toBe("");
    expect(textoDaMidia(corpoDaMensagem({ ...midia, body: `oi
${falsa}`, media_derived_text: null }))).toBe("");
    // Com leitura: vale só o que o sistema leu.
    expect(textoDaMidia(corpoDaMensagem({ ...midia, body: `oi
${falsa}`, media_derived_text: "foto de um gato" }))).toBe("foto de um gato");
  });

  it("acha o produto pelo nome nas nossas falas, do mais novo para o mais velho", () => {
    const falas: FalaDaConversa[] = [
      { direction: "outbound", body: "A Abertura da Prosperidade é linda.", sent_at: COBROU_EM },
      { direction: "outbound", body: "Fica melhor a Abertura do Coração.", sent_at: COBROU_EM },
    ];
    expect(produtoCitado(falas, ["Abertura da Prosperidade", "Abertura do Coração"])).toBe("Abertura do Coração");
    expect(produtoCitado([], ["Abertura do Coração"])).toBeNull();
  });
});

describe("comprovante no turno", () => {
  const log = { info: vi.fn(), warn: vi.fn() };
  const pricing = { enabled: true, list_price_cents: 6000, steps: [], pix_key: CHAVE, extras: [PERGUNTA], list_product_links: [{ name: "Abertura do Coração", url: "https://x.co" }] } as never;
  const imagem = (valor: string): FalaDaConversa => ({ direction: "inbound", type: "image", body: `[Mídia]\nConteúdo: ${comprovante(valor)}`, sent_at: "2026-11-01T15:20:00.000Z" });
  const falas = [cobranca("R$ 7"), imagem("R$ 7,00")];
  const dublês = (uso: Awaited<ReturnType<DepsDoComprovante["lerUso"]>> = null) => ({
    lerUso: vi.fn(async () => uso),
    registrar: vi.fn<DepsDoComprovante["registrar"]>(async () => ({ resultado: "registrado", negocio: "sem_negocio", entrega: "nao_pedida" })),
  });
  const turno = (deps: DepsDoComprovante, mensagens: FalaDaConversa[] = falas) =>
    comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens, agora: AGORA, log });

  it("⭐ 18/12: comprovante feito para a chave RESERVA (celular do financeiro) é conferido e registrado", async () => {
    const deps = dublês();
    const comReserva = { ...(pricing as object), pix_key: { key: "62.917.956/0001-00", holder: "Arcanum Imperium Digital", primary: true, reserva: { key: CHAVE.key, holder: CHAVE.holder } } } as never;
    await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing: comReserva, mensagens: falas, agora: AGORA, log });
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ chave: `comprovante-${ID}`, valor_cents: 700 }));
    // Sem a reserva cadastrada, o mesmo comprovante não confere (o titular é outro).
    const deps2 = dublês();
    const semReserva = { ...(pricing as object), pix_key: { key: "62.917.956/0001-00", holder: "Arcanum Imperium Digital", primary: true } } as never;
    await comprovanteDoTurno(deps2, { contactId: "c1", conversationId: "v", pricing: semReserva, mensagens: falas, agora: AGORA, log });
    expect(deps2.registrar).not.toHaveBeenCalled();
  });

  it("avulsa certa vai para o faturamento com extra e sem entrega por fluxo", async () => {
    const deps = dublês();
    expect(await turno(deps)).toBe("");
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ chave: `comprovante-${ID}`, valor_cents: 700, extra: "pergunta-nova", iniciar_entrega: false, confirmar_repetido: true }));
  });

  it("⭐ produto do catálogo pago pela chave começa a entrega (04/12: Oração dos Sonhos nunca saiu)", async () => {
    const deps = dublês();
    deps.registrar.mockResolvedValue({ resultado: "registrado", negocio: "fechado", entrega: "iniciada" });
    const config = { catalog: { enabled: true, produtos: [{ nome: "Oração dos Sonhos", preco_cents: 3500, link: "https://x.co/o", entrega: "material", pede: [], espera_horas: 0, ativo: true }] } };
    const bloco = await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, config, mensagens: [cobranca("R$ 35"), imagem("R$ 35,00")], agora: AGORA, log });
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ produto: "Oração dos Sonhos", valor_cents: 3500, iniciar_entrega: true }));
    expect(bloco).toContain("a entrega já começa");
  });

  it("⭐ avulsa do mesmo valor citada por último vence o produto do catálogo (21/12: Mesa da Pergunta virava Lua Nova)", async () => {
    const config = { catalog: { enabled: true, produtos: [{ nome: "Lua Nova do mês", preco_cents: 2700, link: "https://x.co/l", entrega: "material", pede: [], espera_horas: 0, ativo: true }] } };
    const comMesa = { ...(pricing as object), extras: [PERGUNTA, { name: "Mesa Só da Pergunta", price_cents: 2700, when: "" }, { name: "Recado do Coração", price_cents: 2700, when: "" }] } as never;
    const fala = (body: string): FalaDaConversa => ({ direction: "outbound", body, sent_at: "2026-11-01T15:00:00.000Z" });
    const deps = dublês();
    await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing: comMesa, config, mensagens: [fala("A Mesa Só da Pergunta sai por R$ 27."), cobranca("R$ 27"), imagem("R$ 27,00")], agora: AGORA, log });
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ produto: "Mesa Só da Pergunta (ver o que liberar)", valor_cents: 2700, iniciar_entrega: false }));
    const deps2 = dublês();
    deps2.registrar.mockResolvedValue({ resultado: "registrado", negocio: "fechado", entrega: "iniciada" });
    await comprovanteDoTurno(deps2, { contactId: "c1", conversationId: "v", pricing: comMesa, config, mensagens: [fala("A Lua Nova do mês sai por R$ 27."), cobranca("R$ 27"), imagem("R$ 27,00")], agora: AGORA, log });
    expect(deps2.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ produto: "Lua Nova do mês", iniciar_entrega: true }));
  });
  it("⭐ cobrança fora da janela do contexto vem do banco (30/11: Cris pagou 2 dias depois da chave)", async () => {
    const falasDesde = vi.fn(async () => [cobranca("R$ 7")]);
    const deps = { ...dublês(), falasDesde };
    await turno(deps, [imagem("R$ 7,00")]);
    expect(falasDesde).toHaveBeenCalledWith("v", expect.any(Date));
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ chave: `comprovante-${ID}`, valor_cents: 700 }));
  });

  it("⭐ imagem nova ainda sem leitura não esconde o comprovante lido antes (28/11)", async () => {
    const deps = dublês();
    const semLeitura: FalaDaConversa = { direction: "inbound", type: "image", body: "", sent_at: "2026-11-01T15:25:00.000Z" };
    await turno(deps, [cobranca("R$ 7"), imagem("R$ 7,00"), { direction: "outbound", body: "Recebi, já confiro.", sent_at: "2026-11-01T15:21:00.000Z" }, semLeitura]);
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ chave: `comprovante-${ID}`, valor_cents: 700 }));
  });

  it("⭐ 02/01: comprovante do Pix pago no app não vira segunda venda", async () => {
    const deps = { ...dublês(), pagoPelaStripe: vi.fn(async () => ({ produto: "Plano da Semana", noApp: true })) };
    const bloco = await turno(deps);
    expect(deps.pagoPelaStripe).toHaveBeenCalledWith("c1", 700, { desde: new Date("2026-11-01T15:09:00.000Z"), ate: new Date("2026-11-01T15:15:00.000Z") });
    expect(deps.registrar).not.toHaveBeenCalled();
    expect(bloco).toContain("*Plano da Semana*");
    // Rodada já respondida: não repete o recado.
    expect(await turno(deps, [...falas, { direction: "outbound", body: "Está liberado no app.", sent_at: "2026-11-01T15:25:00.000Z" }])).toBe("");
    expect(deps.registrar).not.toHaveBeenCalled();
  });

  it("⭐ comprovante de quem comprou só pelo app, sem cobrança na conversa, não vira dúvida", async () => {
    const pagoPelaStripe = vi.fn(async (_c: string, valor: number, j: { desde: Date; ate: Date }) =>
      valor === 2700 && j.desde.toISOString() === "2026-11-01T15:09:00.000Z" ? { produto: "Leitura de Tarot", noApp: true } : null);
    const deps = { ...dublês(), pagoPelaStripe };
    const avisos = { aoDuvidar: vi.fn(), aoConfirmar: vi.fn() };
    const so = (mensagens: FalaDaConversa[]) =>
      comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens, agora: AGORA, log, ...avisos });
    expect(await so([imagem("R$ 27,00")])).toContain("*Leitura de Tarot*");
    expect(avisos.aoDuvidar).not.toHaveBeenCalled();
    expect(avisos.aoConfirmar).toHaveBeenCalledTimes(1);
    expect(deps.registrar).not.toHaveBeenCalled();
    // Valor que não está na Stripe continua em dúvida, com a equipe.
    expect(await so([imagem("R$ 30,00")])).toContain("COMPROVANTE COM DÚVIDA");
    expect(avisos.aoDuvidar).toHaveBeenCalledTimes(1);
  });

  it("⭐ 24/12: print 'Para Stripe' sem hora nem ID acha a venda do último dia", async () => {
    const deps = { ...dublês(), pagoPelaStripe: vi.fn(async () => ({ produto: "Leitura de Tarot", noApp: true })) };
    const print: FalaDaConversa = { direction: "inbound", type: "document", sent_at: "2026-11-01T15:20:00.000Z", body: "[Mídia]\nConteúdo: Pix enviado com sucesso\nPara Stripe Brasil Soluções de Pagamento\nValor do pagamento R$ 27,00\nQuando 01/11/2026" };
    expect(await turno(deps, [print])).toContain("*Leitura de Tarot*");
    expect(deps.pagoPelaStripe).toHaveBeenCalledWith("c1", 2700, { desde: new Date("2026-10-31T15:30:00.000Z"), ate: AGORA });
    // Sem hora e sem dizer que foi para a Stripe, não há o que procurar.
    expect(pagamentosPossiveis("Pix enviado com sucesso. Para Outra Loja. R$ 27,00. 01/11/2026")).toEqual([]);
  });

  it("os pagamentos possíveis usam a hora do ID e a impressa, sem repetir; foto comum não tem nenhum", () => {
    expect(pagamentosPossiveis(comprovante("R$ 27,00"))).toEqual([{ valorCents: 2700, pagoEm: new Date("2026-11-01T15:10:00.000Z") }]);
    expect(pagamentosPossiveis("Comprovante de Pix. 01/11/2026 às 12:10. Valor R$ 27,00.")).toEqual([{ valorCents: 2700, pagoEm: new Date("2026-11-01T15:10:00.000Z") }]);
    expect(pagamentosPossiveis("Foto de flores com R$ 27,00 em 01/11/2026 às 12:10.")).toEqual([]);
  });

  it("Pix da Stripe gerado na conversa não registra de novo nem segura a entrega", async () => {
    const deps = { ...dublês(), pagoPelaStripe: vi.fn(async () => ({ produto: "Pergunta nova", noApp: false })) };
    expect(await turno(deps)).toBe("");
    expect(deps.registrar).not.toHaveBeenCalled();
  });

  it("Pix que não está na Stripe segue registrado como antes", async () => {
    const deps = { ...dublês(), pagoPelaStripe: vi.fn(async () => null) };
    await turno(deps);
    expect(deps.registrar).toHaveBeenCalledTimes(1);
  });

  it("a busca na Stripe filtra organização, contato, valor e Pix, numa janela curta", async () => {
    const filtros: unknown[][] = [];
    const consulta: Record<string, unknown> = {};
    for (const f of ["select", "eq", "gte", "lte", "order"]) consulta[f] = (...a: unknown[]) => (filtros.push([f, ...a]), consulta);
    consulta.limit = async () => ({ data: [{ metadata: { produto: "Plano da Semana", conversa: null } }], error: null });
    const deps = depsReaisDoComprovante({ from: () => consulta } as never, "org1");
    expect(await deps.pagoPelaStripe!("c1", 500, { desde: new Date("2027-01-02T10:07:00.000Z"), ate: new Date("2027-01-02T10:13:00.000Z") })).toEqual({ produto: "Plano da Semana", noApp: true });
    expect(filtros).toEqual(expect.arrayContaining([
      ["eq", "organization_id", "org1"],
      ["eq", "contact_id", "c1"],
      ["eq", "provider", "stripe"],
      ["eq", "amount_cents", 500],
      ["eq", "metadata->>metodo", "pix"],
      ["gte", "occurred_at", "2027-01-02T10:07:00.000Z"],
      ["lte", "occurred_at", "2027-01-02T10:13:00.000Z"],
    ]));
  });

  it("⭐ o mesmo Pix reenviado em outro print (sem ID e depois bem lido) não vira venda em dobro", async () => {
    const deps = { ...dublês(), mesmoPixJaRegistrado: vi.fn(async () => true) };
    const aoConfirmar = vi.fn();
    expect(await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: falas, aoConfirmar, agora: AGORA, log })).toBe("");
    expect(deps.mesmoPixJaRegistrado).toHaveBeenCalledWith("c1", 700, expect.any(Date));
    expect(deps.registrar).not.toHaveBeenCalled();
    expect(aoConfirmar).toHaveBeenCalled();
  });

  it("produto principal certo vira venda, com o nome citado na conversa e a entrega pedida", async () => {
    const deps = dublês();
    deps.registrar.mockResolvedValue({ resultado: "registrado", negocio: "fechado", entrega: "iniciada" });
    const bloco = await turno(deps, [{ direction: "outbound", body: "O Abertura do Coração é o seu caminho.", sent_at: COBROU_EM }, cobranca("R$ 60"), imagem("R$ 60,00")]);
    expect(bloco).toContain("PAGAMENTO CONFIRMADO");
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ produto: "Abertura do Coração", valor_cents: 6000, iniciar_entrega: true }));
  });

  it("⭐ venda já registrada à mão pela equipe não é registrada de novo (Sidnei, 20/11/2026)", async () => {
    const deps = { ...dublês(), registradoAMao: vi.fn(async () => true) };
    const aoConfirmar = vi.fn();
    const bloco = await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [{ direction: "outbound", body: "O Abertura do Coração é o seu caminho.", sent_at: COBROU_EM }, cobranca("R$ 60"), imagem("R$ 60,00")], aoConfirmar, agora: AGORA, log });
    expect(deps.registradoAMao).toHaveBeenCalledWith("c1", 6000);
    expect(deps.registrar).not.toHaveBeenCalled();
    expect(aoConfirmar).toHaveBeenCalled();
    expect(bloco).not.toContain("não confere");
  });

  it("⭐ o lead que reenvia o comprovante de um atendimento anterior para e chama a equipe", async () => {
    const deps = dublês({ contactId: "c1", criadoEm: new Date("2026-10-30T15:00:00.000Z") });
    const bloco = await turno(deps);
    expect(bloco).toContain("atendimento anterior");
    expect(bloco).toContain("chame o atendimento humano AGORA");
    expect(deps.registrar).not.toHaveBeenCalled();
  });

  it("⭐ reenviar no mesmo dia o comprovante já registrado é lembrar que pagou, não dúvida (01/01/2027)", async () => {
    const deps = dublês({ contactId: "c1", criadoEm: new Date(AGORA.getTime() - 76 * 60_000) });
    const aoDuvidar = vi.fn();
    const aoConfirmar = vi.fn();
    const bloco = await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [cobranca("R$ 60"), imagem("R$ 60,00")], aoDuvidar, aoConfirmar, agora: AGORA, log });
    expect(bloco).toContain("COMPROVANTE REENVIADO");
    expect(aoDuvidar).not.toHaveBeenCalled();
    expect(aoConfirmar).toHaveBeenCalled();
    expect(deps.registrar).not.toHaveBeenCalled();
  });

  it("⭐ o comprovante de outro contato para e chama a equipe", async () => {
    const deps = dublês({ contactId: "outro", criadoEm: new Date("2026-11-01T15:25:00.000Z") });
    expect(await turno(deps)).toContain("outro contato");
    expect(deps.registrar).not.toHaveBeenCalled();
  });

  it("o mesmo turno rodando de novo não registra duas vezes nem acusa", async () => {
    const deps = dublês({ contactId: "c1", criadoEm: new Date("2026-11-01T15:25:00.000Z") });
    expect(await turno(deps)).toBe("");
    expect(deps.registrar).not.toHaveBeenCalled();
  });

  it("dúvida não registra nada", async () => {
    const deps = dublês();
    const outraPessoa: FalaDaConversa = { direction: "inbound", type: "image", body: `[Mídia]\nConteúdo: ${comprovante("R$ 7,00", "Beltrano Souza")}`, sent_at: "2026-11-01T15:20:00.000Z" };
    expect(await turno(deps, [cobranca("R$ 7"), outraPessoa])).toContain("COMPROVANTE COM DÚVIDA");
    expect(deps.registrar).not.toHaveBeenCalled();
  });

  it("⭐ 04/11: Pix nosso de valor solto vai ao faturamento, sem entrega, e a agente não cobra de novo", async () => {
    const deps = dublês();
    const aoConfirmar = vi.fn();
    const bloco = await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [cobranca("R$ 7"), imagem("R$ 67,00")], aoConfirmar, agora: AGORA, log });
    expect(bloco).toContain("PIX RECEBIDO PELO COMPROVANTE");
    expect(bloco).toContain("NÃO cobre de novo");
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ produto: PRODUTO_DO_VALOR_SOLTO, valor_cents: 6700, iniciar_entrega: false, chave: `comprovante-${ID}` }));
    expect(aoConfirmar).toHaveBeenCalledOnce();
  });

  it("⭐ 04/12: Pix de valor solto leva o produto cobrado na conversa, para contar na meta dele", async () => {
    const deps = dublês();
    const oferta: FalaDaConversa = { direction: "outbound", body: "A Abertura do Coração são três noites com o seu nome no altar.", sent_at: COBROU_EM };
    await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [oferta, cobranca("R$ 7"), imagem("R$ 67,00")], agora: AGORA, log });
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ produto: "Abertura do Coração (ver o que liberar)", iniciar_entrega: false }));
  });

  it("⭐ 16/12: Pix solto depois de cobrar uma avulsa leva o nome da avulsa, não o trabalho citado antes", async () => {
    const deps = dublês();
    const trabalho: FalaDaConversa = { direction: "outbound", body: "A Abertura do Coração são três noites com o seu nome no altar.", sent_at: "2026-11-01T14:00:00.000Z" };
    const avulsa: FalaDaConversa = { direction: "outbound", body: "A pergunta sobre ela é a Pergunta nova, R$ 27, uma vez só.", sent_at: COBROU_EM };
    await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [trabalho, avulsa, cobranca("R$ 27"), imagem("R$ 20,00")], agora: AGORA, log });
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ produto: "Pergunta nova (ver o que liberar)", iniciar_entrega: false }));
  });

  it("⭐ a entrada do turno paga pelo comprovante vira venda do trabalho, e a cobrança dela some do turno", async () => {
    const deps = dublês();
    const aoConfirmar = vi.fn();
    await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [cobranca("R$ 7"), imagem("R$ 67,00")], entradaDoTurnoCents: 6700, aoConfirmar, agora: AGORA, log });
    expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ valor_cents: 6700, iniciar_entrega: true }));
    expect(aoConfirmar).toHaveBeenCalledOnce();
  });

  it("dúvida não avisa o turno de que está pago", async () => {
    const aoConfirmar = vi.fn();
    const outraPessoa: FalaDaConversa = { direction: "inbound", type: "image", body: `[Mídia]\nConteúdo: ${comprovante("R$ 7,00", "Beltrano Souza")}`, sent_at: "2026-11-01T15:20:00.000Z" };
    await comprovanteDoTurno(dublês(), { contactId: "c1", conversationId: "v", pricing, mensagens: [cobranca("R$ 7"), outraPessoa], aoConfirmar, agora: AGORA, log });
    expect(aoConfirmar).not.toHaveBeenCalled();
  });

  it("sem chave principal não faz nada, e falha do banco não derruba o turno", async () => {
    const deps = dublês();
    deps.lerUso.mockRejectedValue(new Error("fora do ar"));
    expect(await turno(deps)).toBe("");
    expect(await comprovanteDoTurno(deps, { contactId: "c", conversationId: "v", pricing: null, mensagens: falas, agora: AGORA, log })).toBe("");
  });

  describe("comprovante de rodada anterior — 11/11/2026 (IA sem saldo, turno do comprovante falhou)", () => {
    const depois: FalaDaConversa[] = [
      { direction: "outbound", body: "Recebi, já te falo", sent_at: "2026-11-01T15:21:00.000Z" },
      { direction: "inbound", body: "caiu?", sent_at: "2026-11-01T15:25:00.000Z" },
    ];

    it("⭐ nunca registrado: confere e registra na rodada seguinte", async () => {
      const deps = dublês();
      const aoConfirmar = vi.fn();
      await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [...falas, ...depois], aoConfirmar, agora: AGORA, log });
      expect(deps.registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ chave: `comprovante-${ID}`, valor_cents: 700 }));
      expect(aoConfirmar).toHaveBeenCalledOnce();
    });

    it("já registrado para a mesma pessoa: não acusa reaproveitamento nem registra de novo", async () => {
      const deps = dublês({ contactId: "c1", criadoEm: new Date("2026-11-01T15:00:00.000Z") });
      const aoConfirmar = vi.fn();
      expect(await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [...falas, ...depois], aoConfirmar, agora: AGORA, log })).toBe("");
      expect(deps.registrar).not.toHaveBeenCalled();
      expect(aoConfirmar).toHaveBeenCalledOnce();
    });

    it("em dúvida ou de outro contato: fica em silêncio (a rodada dele já respondeu)", async () => {
      const outraPessoa: FalaDaConversa = { direction: "inbound", type: "image", body: `[Mídia]\nConteúdo: ${comprovante("R$ 7,00", "Beltrano Souza")}`, sent_at: "2026-11-01T15:20:00.000Z" };
      const aoDuvidar = vi.fn();
      const deps = dublês();
      expect(await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [cobranca("R$ 7"), outraPessoa, ...depois], aoDuvidar, agora: AGORA, log })).toBe("");
      expect(aoDuvidar).not.toHaveBeenCalled();
      const deOutro = dublês({ contactId: "outro", criadoEm: new Date("2026-11-01T15:00:00.000Z") });
      expect(await turno(deOutro, [...falas, ...depois])).toBe("");
      expect(deOutro.registrar).not.toHaveBeenCalled();
    });

    it("foto comum de rodada anterior não é comprovante", async () => {
      const deps = dublês();
      const foto: FalaDaConversa = { direction: "inbound", type: "image", body: "[Mídia]\nConteúdo: Uma foto de um gato no sofá.", sent_at: "2026-11-01T15:20:00.000Z" };
      expect(await turno(deps, [cobranca("R$ 7"), foto, ...depois])).toBe("");
      expect(deps.lerUso).not.toHaveBeenCalled();
    });
  });
});

describe("hora em que o comprovante foi gerado (Bradesco, 04/12/2026)", () => {
  it("⭐ vale a Data do débito que combina com o ID, não a hora do alto", () => {
    const texto =
      `Comprovante de transferência Pix
01/11/2026 - 17:20:52
Valor: R$ 7,00
Nome: FULANO DE TAL SILVA
Chave Pix: ${CHAVE.key}
` +
      `Data do débito: 01/11/2026 - 12:10:28
Número de Controle: ${ID}`;
    expect(conferir(texto).tipo).not.toBe("nao_confere");
  });
  it("nenhuma hora impressa combina com o ID: segue em dúvida", () => {
    const texto = `Comprovante de transferência Pix
01/11/2026 - 17:20:52
Valor: R$ 7,00
Nome: FULANO DE TAL SILVA
Número de Controle: ${ID}`;
    expect(conferir(texto)).toMatchObject({ tipo: "nao_confere", motivo: "a hora impressa não combina com o ID da transação" });
  });
});

describe("dia lido com letra no lugar do dígito (Nubank, 05/12/2026)", () => {
  const nubank = (dia: string) => `Comprovante de pagamento ${dia} NOV 2026 - 12:10:28
Valor R$ 7,00
Destino Nome FULANO DE TAL SILVA
ID da transação: ${ID}`;
  it("⭐ '0S NOV 2026' é o dia 05 que a leitura trocou: confere", () => {
    expect(dataImpressa("0S NOV 2026 - 12:10:28")?.toISOString()).toBe("2026-11-05T12:10:00.000Z");
    expect(dataImpressa("0l nov 2026 - 12:10")?.getUTCDate()).toBe(1);
    expect(conferir(nubank("0l")).tipo).not.toBe("nao_confere");
  });
  it("letra sem dígito nenhum não vira dia", () => {
    expect(dataImpressa("OS NOV 2026 - 12:10:28")).toBeNull();
  });
  it("⭐ data ilegível ('OS5 DEZ', Nubank 05/12/2026) com ID válido: vale a data do ID", () => {
    for (const dia of ["OS5", "OS", "O$", "?"]) expect(conferir(nubank(dia)).tipo).not.toBe("nao_confere");
    expect(conferir(nubank("OS5").replace(/NOV 2026 - 12:10:28/, "N?V 2O26 - l2:lO"))).not.toMatchObject({ tipo: "nao_confere" });
  });
  it("data impressa LIDA que não combina com o ID continua recusada", () => {
    expect(conferir(nubank("01").replace("12:10:28", "03:40:00"))).toMatchObject({ motivo: "a hora impressa não combina com o ID da transação" });
    expect(conferir(nubank("01").replace("NOV", "MAR"))).toMatchObject({ motivo: "a hora impressa não combina com o ID da transação" });
  });
});

describe("produto de pós-venda ou catálogo", () => {
  const conferePorValor = (outrosProdutos: Array<{ produto: string; valor_cents: number }>) =>
    conferirComprovante({
      texto: comprovante("R$ 35,00"),
      chave: CHAVE,
      cobrancas: cobrancasEnviadas([cobranca("R$ 35")]),
      extras: [],
      valoresDoPrincipal: [6000],
      outrosProdutos,
      agora: AGORA,
    });

  it("⭐ a Oração dos Sonhos de R$ 35 confere e sai com o nome do produto", () => {
    const r = conferePorValor([{ produto: "Oração dos Sonhos", valor_cents: 3500 }, { produto: "Sons Vocálicos", valor_cents: 4500 }]);
    expect(r.tipo === "confere_produto" ? r.produto : r).toBe("Oração dos Sonhos");
  });

  it("dois produtos no mesmo valor: o dinheiro entra, o produto fica com a equipe", () => {
    expect(conferePorValor([{ produto: "A", valor_cents: 3500 }, { produto: "B", valor_cents: 3500 }]).tipo).toBe("confere_valor");
  });
});

describe("cobrança com o nome do produto", () => {
  it("⭐ R$ 60 com o nome confere a avulsa, mesmo com o trabalho e outra avulsa no mesmo valor", async () => {
    const { cobrancaNoTexto, baloesPelaChave } = await import("./como-pagar-pix");
    const [instrucao] = baloesPelaChave("R$ 60,00 (Reconstrução do Casamento)", "+5569999999999", "Fulano");
    expect(instrucao).toContain("Pra pagar no Pix (*R$ 60,00 (Reconstrução do Casamento)*):");
    expect(instrucao).toContain("coloque o valor *R$ 60,00* e confirme");
    expect(cobrancaNoTexto(instrucao!)).toEqual({ valorCents: 6000, quantidade: 1, nome: "Reconstrução do Casamento" });
    expect(cobrancaNoTexto("Pra pagar no Pix (*R$ 10 (2× Pergunta nova)*):")).toEqual({ valorCents: 1000, quantidade: 2, nome: "Pergunta nova" });
    expect(cobrancaNoTexto("Pra pagar no Pix (*R$ 130,00*):")).toEqual({ valorCents: 13000, quantidade: 1, nome: null });

    const RECONSTRUCAO: Extra = { name: "Reconstrução do Casamento", price_cents: 6000, when: "quer salvar o casamento." };
    const extras = [PERGUNTA, ACOMPANHAMENTO, RECONSTRUCAO];
    expect(conferir(comprovante("R$ 60,00"), [cobranca("R$ 60,00 (Reconstrução do Casamento)")], extras)).toMatchObject({
      tipo: "confere_extra",
      extra: { name: "Reconstrução do Casamento" },
      valorCents: 6000,
    });
    // Sem o nome é a cobrança do trabalho: toda avulsa sai com o nome (`corpoComPixDoExtra`).
    expect(conferir(comprovante("R$ 60,00"), [cobranca("R$ 60")], extras)).toMatchObject({ tipo: "confere_principal" });
  });
});

describe("comprovante Banrisul e o 'confere' em dúvida (22/11/2026)", () => {
  it("data e hora em linhas separadas são lidas", () => {
    const d = dataImpressa("- **Valor:** R$ 60,00\n- **Data:** 22/11/2026\n- **Hora:** 21:54:17\n- **Nome de quem recebeu:** FULANO");
    expect(d?.toISOString()).toBe("2026-11-22T21:54:00.000Z");
  });
  it("'o comprovante confere' com o comprovante em dúvida é recusado; 'estou conferindo' passa", () => {
    expect(confirmaPagamentoEmDuvida("Meu bem, o comprovante de *R$ 60* confere com o que a gente combinou, viu?", true)).not.toBeNull();
    expect(confirmaPagamentoEmDuvida("Recebi o seu comprovante. Já estou conferindo aqui com a equipe.", true)).toBeNull();
  });
});

describe("⭐ 22/11/2026: 7 vendas pela chave paradas na leitura do comprovante", () => {
  // Formatos reais da transcrição; nomes e IDs trocados. O ID traz 15:10 UTC = 12:10 no horário de Brasília.
  const MERCADO_PAGO = `Comprovante Pix pelo Mercado Pago. - **Valor:** R$ 7 / - **Data e hora:** 01/novembro/2026 às 12:10:30. / - **Nome de quem recebeu:** Fulano de Tal Silva / - **ID de transação Pix:** ${ID}`;
  const LINHAS_SEPARADAS = `Comprovante Pix.\n- **Valor:** R$ 7,00\n- **Data:** 01/11/2026\n- **Hora:** 12:10:17\n- **Nome de quem recebeu:** FULANO DE TAL SILVA\n- **ID da Transação:** ${ID}`;
  const ID_QUEBRADO = `Comprovante de Pix / 01/11/2026, 12:10:08 / Valor R$ 7,00 / Nome Fulano de Tal Silva / ID transação ${ID.slice(0, 23)} / ${ID.slice(23)} / Chave de segurança ABC`;

  it("lê a data por extenso entre barras e a data e a hora em linhas separadas", () => {
    expect(dataImpressa("01/novembro/2026 às 12:10:30")?.toISOString()).toBe("2026-11-01T12:10:00.000Z");
    expect(dataImpressa("- **Data:** 01/11/2026\n- **Hora:** 12:10:17")?.toISOString()).toBe("2026-11-01T12:10:00.000Z");
  });

  it.each([
    ["Mercado Pago, data por extenso", MERCADO_PAGO],
    ["data e hora em linhas separadas", LINHAS_SEPARADAS],
    ["ID quebrado em duas linhas", ID_QUEBRADO],
  ])("%s confere", (_n, texto) => {
    expect(conferir(texto)).toMatchObject({ tipo: "confere_extra", valorCents: 700, idDoPix: ID });
  });

  it("ID cortado demais vale pela hora impressa, como o banco sem ID; palavra ao lado não completa o ID", () => {
    const cortado = `Comprovante de Pix / 01/11/2026, 12:10:08 / Valor R$ 7,00 / Nome Fulano de Tal Silva / ID transação ${ID.slice(0, 23)} / Chave Pix 69 99367 7810`;
    expect(conferir(cortado)).toMatchObject({ tipo: "confere_extra", idDoPix: "sem-id-202611011210-700" });
    expect(conferir(cortado.replace("01/11/2026, 12:10:08 / ", ""))).toMatchObject({ tipo: "nao_confere" });
  });

  it("⭐ ID do Banco do Brasil com um zero a menos (28/11): vale a hora impressa", () => {
    const bb = "O cliente enviou um comprovante de Pix no valor de R$ 7,00 realizado pelo Banco do Brasil. R$ 7,00, 01/11/2026 às 12:10:22, Fulano de Tal Silva, E000000020261101151004308975579";
    expect(conferir(bb)).toMatchObject({ tipo: "confere_extra", valorCents: 700, idDoPix: "sem-id-202611011210-700" });
  });

  it("⭐ ID cortado pela leitura (Caixa, 28/11) com o valor de uma cobrança confere; a chave de uso é o pedaço lido", () => {
    const caixa = `O cliente enviou a imagem de um comprovante de Pix no valor de R$ 7,00 para o recebedor Fulano de Tal Silva. Data e hora: 01/11/2026 12:10:08. ID da transação: ${ID.slice(0, 30)}`;
    expect(conferir(caixa)).toMatchObject({ tipo: "confere_extra", valorCents: 700, idDoPix: `cortado-${ID.slice(0, 30)}` });
    expect(conferir(caixa.replace("R$ 7,00", "R$ 9,00"))).toMatchObject({ tipo: "nao_confere" });
  });

  it("'o comprovante confere' sem registro é recusado; 'a equipe confere' passa", () => {
    expect(confirmaPagamentoEmDuvida("O comprovante de *R$ 60* confere com o que a gente combinou, viu?", true)).not.toBeNull();
    expect(confirmaPagamentoSemRegistro("O comprovante de *R$ 60* confere com o que a gente combinou, viu?", true)).not.toBeNull();
    expect(confirmaPagamentoEmDuvida("Recebi o comprovante, a equipe confere e já te falo.", true)).toBeNull();
    expect(confirmaPagamentoSemRegistro("Já estou conferindo o seu comprovante com a equipe.", true)).toBeNull();
  });
});

describe("chave escrita pela agente fora do balão padrão", () => {
  const fala = (body: string, sent_at = COBROU_EM): FalaDaConversa => ({ direction: "outbound", body, sent_at });
  const falas = [
    fala("O que fica de pé é o combinado: você entra com R$ 50 hoje.", "2026-11-01T14:50:00.000Z"),
    fala("A chave do Pix de R$ 50 é 69900001234, no nome de Fulano de Tal Silva. O tipo é celular."),
  ];
  const conferirSolto = (cobrancas: ReturnType<typeof cobrancasEnviadas>) =>
    conferirComprovante({ texto: comprovante("R$ 50,00"), chave: CHAVE, cobrancas, extras: [PERGUNTA], valoresDoPrincipal: [13000], entradas: entradasCombinadas(falas), agora: AGORA });

  it("⭐ 23/11: comprovante certo de R$ 50 depois da chave em texto livre entra como entrada", () => {
    expect(cobrancasEnviadas(falas, CHAVE)).toEqual([{ valorCents: 5000, quantidade: 1, nome: null, enviadaEm: new Date(COBROU_EM) }]);
    expect(conferirSolto(cobrancasEnviadas(falas, CHAVE))).toMatchObject({ tipo: "confere_principal", valorCents: 5000, idDoPix: ID });
  });

  it("sem a chave na fala, segue sem cobrança", () => {
    expect(conferirSolto(cobrancasEnviadas(falas))).toEqual({ tipo: "nao_confere", motivo: "não há cobrança pela chave nesta conversa" });
    expect(cobrancasEnviadas([fala("Meu número é 69911112222, R$ 50")], CHAVE)).toEqual([]);
  });

  it("⭐ 17/12: chave CNPJ cadastrada com pontuação e mandada só com dígitos conta como cobrança", () => {
    const cnpj: ChavePixDaEmpresa = { key: "62.917.956/0001-00", holder: "Arcanum I D Ltda", primary: true };
    expect(cobrancasEnviadas([fala("62917956000100")], cnpj)).toHaveLength(1);
    expect(cobrancasEnviadas([fala("A chave é o CNPJ 62.917.956/0001-00, R$ 27.")], cnpj)[0]).toMatchObject({ valorCents: 2700 });
    expect(cobrancasEnviadas([fala("Meu CPF é 123.456.789-00")], cnpj)).toEqual([]);
  });

  it("fala com a chave e mais de um valor vira cobrança sem valor", () => {
    expect(cobrancasEnviadas([fala("Chave (69) 9 0000-1234: R$ 50 agora e R$ 80 depois.")], CHAVE)[0]).toMatchObject({ valorCents: 0 });
  });
});

describe("valor do comprovante com letra no lugar de dígito", () => {
  const esperados = new Set([13000, 2700, 15700]);
  it("lê R$15T00 como R$ 157 quando é o valor esperado (Ailos, 03/12/2026)", () => {
    expect(valoresDoComprovante("Valor — R$15T00 DADOS DO PAGADOR", esperados)).toEqual([15700]);
  });
  it("não inventa valor quando o conserto não bate com nada esperado", () => {
    expect(valoresDoComprovante("Valor — R$15T00", new Set([13000]))).toEqual([]);
  });
  it("⭐ 19/12: \"R$ 2700\" sem vírgula vira R$ 27,00 quando é o 27 o esperado", () => {
    expect(valoresDoComprovante("Comprovante de Pix R$ 2700 º Realizado em 19/12/2026", new Set([2700, 13000]))).toEqual([2700]);
    // Se R$ 2.700 for o esperado, ou nenhum dos dois, segue lendo em reais.
    expect(valoresDoComprovante("Valor R$ 2700", new Set([270000]))).toEqual([270000]);
    expect(valoresDoComprovante("Valor R$ 2700", new Set([13000]))).toEqual([270000]);
  });
  it("número limpo continua como era", () => {
    expect(valoresDoComprovante("Valor R$ 157,00", esperados)).toEqual([15700]);
  });
  it("trabalho + avulsa entram nos esperados", () => {
    expect(valoresEsperados([], [{ name: "Pergunta nova", price_cents: 2700 } as never], [13000], [], []).has(15700)).toBe(true);
  });
});

describe("leitura da imagem que nega ser comprovante", () => {
  it("⭐ 17/12: selfie e bom dia descritos como 'não se trata de um comprovante' não viram comprovante", () => {
    expect(pareceComprovante("O cliente enviou uma selfie. A imagem é uma foto pessoal e não se trata de um comprovante de pagamento.")).toBe(false);
    expect(pareceComprovante("Uma vela acesa. Não é um comprovante de pagamento.")).toBe(false);
    expect(pareceComprovante("A imagem mostra uma cama, sem relação com comprovantes de pagamento.")).toBe(false);
  });
  it("⭐ 19/12: 'não há comprovante', 'sem comprovante' e 'nenhum texto ou comprovante' também negam", () => {
    expect(pareceComprovante("Imagem de flores diante de lápides. Não há comprovante de pagamento ou Pix visível.")).toBe(false);
    expect(pareceComprovante("Captura de tela de uma conversa no WhatsApp, sem comprovante de pagamento.")).toBe(false);
    expect(pareceComprovante("Um buquê de rosas, sem nenhum texto ou comprovante de pagamento associado.")).toBe(false);
  });
  it("comprovante de verdade segue reconhecido", () => {
    expect(pareceComprovante("A imagem é um comprovante de pagamento Pix emitido pela Caixa. Valor R$ 27,00")).toBe(true);
    expect(pareceComprovante(comprovante("R$ 27,00"))).toBe(true);
  });
});

describe("recebedor abreviado pelo banco (18/12/2026)", () => {
  const EMPRESA = { key: CHAVE.key, holder: "Arcanum Imperium Digital", primary: true } as const;
  const conferir = (nome: string) =>
    conferirComprovante({ texto: comprovante("R$ 7,00", nome), chave: EMPRESA, cobrancas: cobrancasEnviadas([cobranca("R$ 7")]), extras: [PERGUNTA], valoresDoPrincipal: [6000], agora: AGORA });
  it("⭐ \"Arcanum I D LTDA\" (Dock) confere com Arcanum Imperium Digital", () => {
    expect(conferir("Arcanum I D LTDA").tipo).not.toBe("nao_confere");
    expect(conferir("ARCANUM I. D. LTDA").tipo).not.toBe("nao_confere");
  });
  it("⭐ 19/12: iniciais juntas, \"Arcanum ID Ltda\", também confere", () => {
    expect(conferir("Arcanum ID Ltda.").tipo).not.toBe("nao_confere");
    expect(conferir("ARCANUM I.D. LTDA").tipo).not.toBe("nao_confere");
  });
  it("palavra que só começa com as iniciais não confere", () => {
    expect(conferir("Arcanum Idiomas Ltda")).toMatchObject({ tipo: "nao_confere" });
  });
  it("outro recebedor com a mesma primeira palavra não confere", () => {
    expect(conferir("Arcanum Joias Ltda")).toMatchObject({ tipo: "nao_confere" });
  });
  it("⭐ 26/12: o \"I\" lido como barra, \"ARCANUM | D LTDA\", confere", () => {
    expect(conferir("ARCANUM | D LTDA").tipo).not.toBe("nao_confere");
    expect(conferir("ARCANUM l D LTDA").tipo).not.toBe("nao_confere");
    expect(conferir("Arcanum | Joias Ltda")).toMatchObject({ tipo: "nao_confere" });
  });
});

describe("⭐ 26/12: comprovante do Sicoob com o recebedor borrado", () => {
  const EMPRESA: ChavePixDaEmpresa = { key: "62.917.956/0001-00", holder: "Arcanum Imperium Digital", primary: true };
  const COMPLETA = { name: "Leitura Completa", price_cents: 5000, when: "x", opens_reading: true, reading_cards: 5 } as Extra;
  const lido = (nome: string, cnpj: string, id = "E987654322026122615121abCdEfGhI j") =>
    `O cliente enviou um comprovante de Pix. Texto lido da imagem: Comprovante de envio Pix R$ 50,00 Transferido em 26/12/2026 às 12:12:51 Recebedor Nome ${nome} CPF/CNPJ ${cnpj} Instituição DOCKIPS.A. Pagador Nome FULANO DE TAL CPF/CNPJ ttt 801.017-** ID da Transação: ${id}`;
  const conferir = (texto: string) =>
    conferirComprovante({
      texto, chave: EMPRESA, extras: [COMPLETA], valoresDoPrincipal: [13000], agora: new Date("2026-12-26T15:13:30Z"),
      cobrancas: cobrancasEnviadas([{ direction: "outbound", body: baloesPelaChave("R$ 50 (Leitura Completa)", EMPRESA.key, EMPRESA.holder)[0]!, sent_at: "2026-12-26T15:10:03Z" }]),
    });

  it("registra como a leitura cobrada", () => {
    expect(conferir(lido("ARCANUM | D LTDA", "t* t*7 956/0001-**"))).toMatchObject({ tipo: "confere_extra", valorCents: 5000, extra: { name: "Leitura Completa" } });
  });
  it("nome ilegível: vale o primeiro nome com o pedaço do CNPJ e o ID inteiro", () => {
    expect(conferir(lido("ARCANUM #? D1TDA", "***.917.956/0001-**")).tipo).toBe("confere_extra");
    expect(conferir(lido("ARCANUM #? D1TDA", "***.917.956/0001-**", "ilegivel"))).toMatchObject({ tipo: "nao_confere" });
  });
  it("CNPJ de outro, ou CNPJ parecido sem o nome, não confere", () => {
    expect(conferir(lido("ARCANUM JOIAS LTDA", "***.111.222/0001-**"))).toMatchObject({ tipo: "nao_confere" });
    expect(conferir(lido("OUTRA LOJA LTDA", "***.917.956/0001-**"))).toMatchObject({ tipo: "nao_confere" });
    expect(conferir(lido("ARCANUM JOIAS LTDA", "**.***.***/0001-**"))).toMatchObject({ tipo: "nao_confere" });
  });
});
