/**
 * FLUXO QUE COMEÇA NUM EVENTO DA CAKTO (caixa "Início" com origem Cakto).
 *
 * O que estes testes seguram:
 *  - sem nenhum fluxo de evento, nada muda (os casos de `cakto-compra.test.ts` seguem intactos);
 *  - Pix gerado/abandono inscrevem quem já está no CRM, uma vez por pedido+evento;
 *  - o "Pix gerado" que chega depois da aprovação do MESMO pedido não cobra quem já pagou;
 *  - compra aprovada: fluxo de evento com produto → regra "Entrega…" → fluxo de evento geral,
 *    e quem pagou nunca fica sem entrega porque o fluxo novo falhou;
 *  - o geral não entrega produto que a agente entrega na conversa;
 *  - reembolso: o fluxo do evento começa DEPOIS de os vivos pararem, e a nota diz isso;
 *  - contato bloqueado ou com humano no comando não entra;
 *  - a Stripe (que reusa o módulo) não dispara fluxo "Cakto".
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  aplicarEventoDaCakto,
  type DepsDaCompra,
  escolherFluxoDoEvento,
  type FluxoDoEvento,
} from "@/lib/pagamentos/compra-cakto";
import { produtoCasa } from "@/lib/pagamentos/eventos-da-cakto";
import type { CompraDaCakto } from "@/lib/webhooks/cakto";

function compra(evento: CompraDaCakto["evento"], sobrescreve: Partial<CompraDaCakto> = {}): CompraDaCakto {
  return {
    evento,
    pedidoId: "ped-1",
    refId: null,
    produtoId: "prod-9",
    produtoNome: "Mapa do Ano 2027",
    ofertaNome: null,
    valorCentavos: 6700,
    cupom: null,
    metodo: "pix",
    pagoEm: null,
    status: null,
    cliente: { nome: "Ana", telefone: "+5511987654321", email: "ana@exemplo.com" },
    ...sobrescreve,
  };
}

function fake(fluxos: FluxoDoEvento[], sobrescreve: Partial<DepsDaCompra> = {}) {
  const chamadas: string[] = [];
  const notas: string[] = [];
  const marcas: string[] = [];
  const deps: DepsDaCompra = {
    async acharContato() {
      chamadas.push("acharContato");
      return { id: "c1", tags: [] };
    },
    async gravarCompra() {
      chamadas.push("gravarCompra");
    },
    async anotar(_id, texto) {
      chamadas.push("anotar");
      notas.push(texto);
    },
    async registrarValorNoNegocio() {},
    async pararFluxosVivos(_id, motivo) {
      chamadas.push(`parar:${motivo}`);
      return 1;
    },
    async acharFluxoDeEntrega() {
      chamadas.push("acharFluxo");
      return "fluxo-entrega";
    },
    async inscrever(_id, fluxo) {
      chamadas.push(`inscrever:${fluxo}`);
      return { ok: true };
    },
    async fluxosDoEvento() {
      return fluxos;
    },
    async adicionarTags(_id, tags) {
      marcas.push(...tags);
    },
    ...sobrescreve,
  };
  return { deps, chamadas, notas, marcas };
}

const GERAL: FluxoDoEvento = { id: "fluxo-geral", produtos: [] };
const DO_MAPA: FluxoDoEvento = { id: "fluxo-mapa", produtos: ["mapa do ano"] };
const DE_OUTRO: FluxoDoEvento = { id: "fluxo-outro", produtos: ["curso de tarot"] };

describe("a escolha do fluxo (pura)", () => {
  const produto = { id: "prod-9", nome: "Mapa do Ano 2027" };

  it("o que declara o produto vence o geral, mesmo sendo mais novo", () => {
    expect(escolherFluxoDoEvento([GERAL, DO_MAPA], produto)).toBe("fluxo-mapa");
  });

  it("produto que não casa cai no geral; sem geral, nenhum", () => {
    expect(escolherFluxoDoEvento([DE_OUTRO, GERAL], produto)).toBe("fluxo-geral");
    expect(escolherFluxoDoEvento([DE_OUTRO], produto)).toBeNull();
  });

  it("soComProduto deixa o geral de fora", () => {
    expect(escolherFluxoDoEvento([GERAL], produto, true)).toBeNull();
  });

  it("o filtro casa pelo ID exato ou por parte do nome, sem caixa nem acento", () => {
    expect(produtoCasa(["PROD-9"], produto)).toBe(true);
    expect(produtoCasa(["prod"], produto)).toBe(false);
    expect(produtoCasa(["MAPA DO ANO"], produto)).toBe(true);
    expect(produtoCasa([], produto)).toBe(true);
  });
});

describe("Pix gerado, abandono e afins", () => {
  it("sem fluxo pedindo o evento, segue só registrado — nem procura o contato", async () => {
    const { deps, chamadas } = fake([]);
    expect(await aplicarEventoDaCakto(deps, compra("pix_gerado"))).toEqual({ resultado: "ignorada", evento: "pix_gerado" });
    expect(chamadas).toEqual([]);
  });

  it("com fluxo, inscreve quem está no CRM e marca o pedido+evento", async () => {
    const { deps, chamadas, marcas } = fake([GERAL]);
    expect(await aplicarEventoDaCakto(deps, compra("pix_gerado"))).toEqual({
      resultado: "fluxo_do_evento_iniciado",
      contatoId: "c1",
      fluxoId: "fluxo-geral",
    });
    expect(chamadas).toContain("inscrever:fluxo-geral");
    expect(marcas).toEqual(["cakto:pix_gerado:ped-1"]);
  });

  it("o aviso reenviado não recomeça o fluxo", async () => {
    const { deps, chamadas } = fake([GERAL], {
      async acharContato() {
        return { id: "c1", tags: ["cakto:pix_gerado:ped-1"] };
      },
    });
    const r = await aplicarEventoDaCakto(deps, compra("pix_gerado"));
    expect(r).toMatchObject({ resultado: "fluxo_do_evento_nao_iniciado", contatoId: "c1" });
    expect(chamadas.some((c) => c.startsWith("inscrever"))).toBe(false);
  });

  it("aviso fora de ordem: o pedido já pago não recebe a cobrança dele", async () => {
    const { deps, chamadas } = fake([GERAL], {
      async acharContato() {
        return { id: "c1", tags: ["pago", "compra:ped-1"] };
      },
    });
    expect(await aplicarEventoDaCakto(deps, compra("pix_gerado"))).toEqual({
      resultado: "fluxo_do_evento_nao_iniciado",
      contatoId: "c1",
      motivo: "o pedido já foi pago",
    });
    expect(chamadas.some((c) => c.startsWith("inscrever"))).toBe(false);
  });

  it("produto fora do filtro: nada acontece", async () => {
    const { deps, chamadas } = fake([DE_OUTRO]);
    expect((await aplicarEventoDaCakto(deps, compra("checkout_abandonment"))).resultado).toBe("ignorada");
    expect(chamadas).toEqual([]);
  });

  it("inscrição recusada (já em outro fluxo) não é 'já processada': o motivo aparece e nada é marcado", async () => {
    const { deps, marcas } = fake([GERAL], {
      async inscrever() {
        return { ok: false, motivo: "conflict: contato já está num fluxo" };
      },
    });
    expect(await aplicarEventoDaCakto(deps, compra("pix_gerado"))).toEqual({
      resultado: "fluxo_do_evento_nao_iniciado",
      contatoId: "c1",
      motivo: "conflict: contato já está num fluxo",
    });
    expect(marcas).toEqual([]);
  });

  it("contato bloqueado ou com humano no comando não entra", async () => {
    const { deps, chamadas } = fake([GERAL], {
      async contatoForaDeFluxo() {
        return true;
      },
    });
    expect((await aplicarEventoDaCakto(deps, compra("pix_gerado"))).resultado).toBe("fluxo_do_evento_nao_iniciado");
    expect(chamadas.some((c) => c.startsWith("inscrever"))).toBe(false);
  });

  it("quem nunca falou no WhatsApp fica para uma pessoa", async () => {
    const { deps } = fake([GERAL], {
      async acharContato() {
        return null;
      },
    });
    expect(await aplicarEventoDaCakto(deps, compra("pix_gerado"))).toEqual({ resultado: "contato_nao_encontrado" });
  });
});

describe("compra aprovada", () => {
  it("o fluxo de evento que declara o produto entrega, e a regra 'Entrega…' nem é consultada", async () => {
    const { deps, chamadas } = fake([DO_MAPA]);
    const r = await aplicarEventoDaCakto(deps, compra("purchase_approved"));
    expect(r.resultado).toBe("entrega_iniciada");
    expect(chamadas).toContain("inscrever:fluxo-mapa");
    expect(chamadas).not.toContain("acharFluxo");
    expect(chamadas.indexOf("parar:compra_aprovada")).toBeLessThan(chamadas.indexOf("inscrever:fluxo-mapa"));
  });

  it("fluxo do produto que falha cai na entrega de sempre: quem pagou não fica sem entrega", async () => {
    const { deps, chamadas } = fake([DO_MAPA], {
      async inscrever(_id, fluxo) {
        chamadas.push(`inscrever:${fluxo}`);
        return fluxo === "fluxo-mapa" ? { ok: false, motivo: "flow_not_active: desligado" } : { ok: true };
      },
    });
    const r = await aplicarEventoDaCakto(deps, compra("purchase_approved"));
    expect(r.resultado).toBe("entrega_iniciada");
    expect(chamadas).toContain("inscrever:fluxo-entrega");
  });

  it("o fluxo de evento GERAL não passa por cima da regra 'Entrega…'", async () => {
    const { deps, chamadas } = fake([GERAL]);
    await aplicarEventoDaCakto(deps, compra("purchase_approved"));
    expect(chamadas).toContain("inscrever:fluxo-entrega");
    expect(chamadas).not.toContain("inscrever:fluxo-geral");
  });

  it("sem 'Entrega…', o geral entrega", async () => {
    const { deps, chamadas } = fake([GERAL], {
      async acharFluxoDeEntrega() {
        return null;
      },
    });
    expect((await aplicarEventoDaCakto(deps, compra("purchase_approved"))).resultado).toBe("entrega_iniciada");
    expect(chamadas).toContain("inscrever:fluxo-geral");
  });

  it("o geral não entrega produto que a agente entrega na conversa", async () => {
    const { deps, chamadas } = fake([GERAL], {
      async acharFluxoDeEntrega() {
        return null;
      },
      async entregueNaConversa() {
        return true;
      },
    });
    expect(await aplicarEventoDaCakto(deps, compra("purchase_approved"))).toEqual({
      resultado: "compra_registrada_sem_fluxo",
      contatoId: "c1",
      motivo: "nenhum fluxo de entrega ativo",
    });
    expect(chamadas.some((c) => c.startsWith("inscrever"))).toBe(false);
  });
});

describe("reembolso e chargeback", () => {
  it("o fluxo do evento começa DEPOIS de os vivos pararem, e a nota diz que ele começou", async () => {
    const { deps, chamadas, notas } = fake([GERAL]);
    expect((await aplicarEventoDaCakto(deps, compra("refund"))).resultado).toBe("reembolso_registrado");
    expect(chamadas.indexOf("parar:compra_reembolso")).toBeLessThan(chamadas.indexOf("inscrever:fluxo-geral"));
    expect(notas[0]).toContain("começou o fluxo escolhido para este evento");
  });

  it("sem fluxo do evento, a nota de sempre: uma pessoa deve olhar", async () => {
    const { deps, notas } = fake([]);
    await aplicarEventoDaCakto(deps, compra("chargeback"));
    expect(notas[0]).toContain("uma pessoa deve olhar antes de qualquer nova mensagem");
  });
});

describe("a Stripe reusa o módulo, mas não dispara fluxo 'Cakto'", () => {
  it("sem `fluxosDoEvento`, nenhum fluxo de evento roda", async () => {
    const { deps, chamadas } = fake([GERAL], { fluxosDoEvento: undefined, async acharFluxoDeEntrega() { return null; } });
    expect((await aplicarEventoDaCakto(deps, compra("purchase_approved"))).resultado).toBe("compra_registrada_sem_fluxo");
    expect(chamadas.some((c) => c.startsWith("inscrever"))).toBe(false);
  });

  it("o aviso da Stripe tira `fluxosDoEvento` das dependências", () => {
    const fonte = readFileSync("lib/pagamentos/aviso-de-pagamento-da-stripe.ts", "utf8");
    expect(fonte).toMatch(/const \{ fluxosDoEvento: _soDaCakto, \.\.\.base \} = depsReais\(/);
  });
});
