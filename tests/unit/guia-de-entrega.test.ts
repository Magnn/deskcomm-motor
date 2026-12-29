import { describe, expect, it, vi } from "vitest";

import { BLOCOS_DO_TURNO } from "@/lib/agent-engine/agent/blocos-do-turno";

import {
  blocoDaEntregaDaEntrada,
  TETO_DO_GUIA,
  carregarGuiaDeEntrega,
  guiaDoProdutoDoCatalogo,
  montarBlocoDoGuia,
  trabalhoPagoDasTags,
  type TrechoDoConhecimento,
} from "@/lib/entrega/guia-de-entrega";

const CORACAO = { slug: "abertura-do-coracao", nome: "Abertura do Coração" };

describe("trabalhoPagoDasTags — quem pagou e o quê", () => {
  it("lê o trabalho quando tem `pago` e `produto:<slug>`", () => {
    expect(trabalhoPagoDasTags(["lead", "pago", "produto:abertura-do-coracao", "compra:123"])).toEqual(CORACAO);
    expect(trabalhoPagoDasTags(["produto:limpeza-e-protecao", "pago"])?.nome).toBe("Limpeza e Proteção");
  });

  it("sem `pago` não entrega nada, mesmo com a tag do produto (quem só DISSE que pagou)", () => {
    expect(trabalhoPagoDasTags(["produto:abertura-do-coracao"])).toBeNull();
    expect(trabalhoPagoDasTags([])).toBeNull();
    expect(trabalhoPagoDasTags(null)).toBeNull();
    expect(trabalhoPagoDasTags(undefined)).toBeNull();
  });

  it("produto desconhecido (`produto:outro`) não é um dos trabalhos", () => {
    expect(trabalhoPagoDasTags(["pago", "produto:outro"])).toBeNull();
    expect(trabalhoPagoDasTags(["pago"])).toBeNull();
  });

  it("aceita os quatro trabalhos", () => {
    for (const slug of ["abertura-do-coracao", "abertura-da-prosperidade", "limpeza-e-protecao", "desbloqueio-dos-caminhos"]) {
      expect(trabalhoPagoDasTags(["pago", `produto:${slug}`])?.slug).toBe(slug);
    }
  });

  it("⭐ dois trabalhos pagos: vale o mais recente no livro, não o primeiro das tags (caso de 29/12)", () => {
    const tags = ["produto:abertura-do-coracao", "pago", "produto:oracao-dos-sonhos", "produto:limpeza-e-protecao"];
    const livro = ["Oração dos Sonhos", "Limpeza e Proteção", "Abertura do Coração (ver o que liberar)", "Abertura do Coração"];
    expect(trabalhoPagoDasTags(tags, livro)?.slug).toBe("limpeza-e-protecao");
  });

  it("livro sem trabalho reconhecido, ou com trabalho sem a tag, fica o primeiro das tags", () => {
    const tags = ["pago", "produto:abertura-do-coracao", "produto:limpeza-e-protecao"];
    expect(trabalhoPagoDasTags(tags, [null, "Oração dos Sonhos"])?.slug).toBe("abertura-do-coracao");
    // Desbloqueio no livro mas sem `produto:desbloqueio-dos-caminhos`: não vira trabalho pago.
    expect(trabalhoPagoDasTags(tags, ["Desbloqueio dos Caminhos"])?.slug).toBe("abertura-do-coracao");
    expect(trabalhoPagoDasTags(["produto:limpeza-e-protecao"], ["Limpeza e Proteção"])).toBeNull();
  });
});

describe("montarBlocoDoGuia", () => {
  it("vazio quando não há trecho — nada a injetar", () => {
    expect(montarBlocoDoGuia(CORACAO, [])).toBe("");
  });

  it("nomeia o trabalho pago e manda entregar só ele, uma etapa por vez", () => {
    const b = montarBlocoDoGuia(CORACAO, ["ETAPA 1: acender a vela"]);
    expect(b).toContain('PAGOU "Abertura do Coração"');
    expect(b).toContain("ESTE trabalho e nenhum outro");
    expect(b).toContain("UMA pergunta por mensagem");
    expect(b).toContain("ORDEM DA ENTREGA");
    expect(b).toContain("você mora sozinha ou com quem?");
    expect(b).toContain("não fale em confirmação nem em espera");
    expect(b).toContain("ETAPA 1: acender a vela");
  });

  it("respeita o teto de tamanho", () => {
    const b = montarBlocoDoGuia(CORACAO, ["x".repeat(TETO_DO_GUIA * 3)]);
    expect(b.length).toBeLessThan(TETO_DO_GUIA + 1000);
  });
});

describe("carregarGuiaDeEntrega — o que entra no prompt", () => {
  const t = (source_name: string, content: string): TrechoDoConhecimento => ({ source_name, content });

  it("busca as regras gerais e o guia do trabalho pago", async () => {
    const buscar = vi.fn(async (q: string) =>
      q.includes("regras gerais")
        ? [t("Entregável: regras gerais", "REGRA: uma etapa por vez")]
        : [t("Entregável: Abertura do Coração", "GUIA: vela rosa")],
    );
    const b = await carregarGuiaDeEntrega({ buscar }, CORACAO);
    expect(buscar).toHaveBeenCalledTimes(3);
    expect(buscar.mock.calls[1]?.[0]).toContain("Abertura do Coração");
    expect(b).toContain("REGRA: uma etapa por vez");
    expect(b).toContain("GUIA: vela rosa");
  });

  it("descarta guia de OUTRO trabalho (a busca semântica traz vizinhos parecidos)", async () => {
    const buscar = async () => [
      t("Entregável: Abertura da Prosperidade", "GUIA DA PROSPERIDADE"),
      t("Entregável: Abertura do Coração", "GUIA DO CORAÇÃO"),
    ];
    const b = await carregarGuiaDeEntrega({ buscar }, CORACAO);
    expect(b).toContain("GUIA DO CORAÇÃO");
    expect(b).not.toContain("GUIA DA PROSPERIDADE");
  });

  it("⭐ o acompanhamento do trabalho pago entra DEPOIS do guia, com a ordem de só usar no fim", async () => {
    const buscar = async (q: string) =>
      q.includes("acompanhamento")
        ? [t("Entregável: Abertura do Coração — acompanhamento de 7 dias", "ETAPA 1 DOS SETE DIAS")]
        : [t("Entregável: Abertura do Coração", "NOITE 1"), t("Entregável: Abertura do Coração — acompanhamento de 7 dias", "ETAPA 1 DOS SETE DIAS")];
    const b = await carregarGuiaDeEntrega({ buscar }, CORACAO);
    expect(b).toContain("ACOMPANHAMENTO DEPOIS DO TRABALHO");
    expect(b.indexOf("NOITE 1")).toBeLessThan(b.indexOf("ACOMPANHAMENTO DEPOIS DO TRABALHO"));
    expect(b.indexOf("ACOMPANHAMENTO DEPOIS DO TRABALHO")).toBeLessThan(b.indexOf("ETAPA 1 DOS SETE DIAS"));
    // Uma vez só: o trecho que a busca do guia trouxe junto não entra no meio do guia.
    expect(b.split("ETAPA 1 DOS SETE DIAS")).toHaveLength(2);
  });

  it("⭐ acompanhamento de OUTRO trabalho não vaza para quem pagou este", async () => {
    const buscar = async () => [
      t("Entregável: Abertura do Coração", "NOITE 1"),
      t("Entregável: Limpeza e Proteção — acompanhamento", "BANHO DA LIMPEZA"),
    ];
    const b = await carregarGuiaDeEntrega({ buscar }, CORACAO);
    expect(b).toContain("NOITE 1");
    expect(b).not.toContain("BANHO DA LIMPEZA");
    expect(b).not.toContain("ACOMPANHAMENTO DEPOIS DO TRABALHO");
  });

  it("sem acompanhamento escrito, o bloco é o de sempre", async () => {
    const b = await carregarGuiaDeEntrega({ buscar: async () => [t("Entregável: Abertura do Coração", "NOITE 1")] }, CORACAO);
    expect(b).not.toContain("ACOMPANHAMENTO DEPOIS DO TRABALHO");
  });

  it("descarta materiais que não são de entrega (ficha de oferta, FAQ)", async () => {
    const buscar = async () => [t("Ficha da oferta", "PREÇO R$ 130"), t("Entregável: regras gerais", "REGRA")];
    const b = await carregarGuiaDeEntrega({ buscar }, CORACAO);
    expect(b).toContain("REGRA");
    expect(b).not.toContain("PREÇO");
  });

  it("não repete o mesmo trecho vindo das duas buscas", async () => {
    const buscar = async () => [t("Entregável: regras gerais", "REGRA IGUAL")];
    const b = await carregarGuiaDeEntrega({ buscar }, CORACAO);
    expect(b.split("REGRA IGUAL")).toHaveLength(2);
  });

  it("sem nenhum trecho de entrega, devolve vazio (o turno segue sem bloco)", async () => {
    // Sem guia, quem pagou ainda assim tem a compra confirmada: a agente não cobra de novo nem inventa a entrega.
    for (const semGuia of [await carregarGuiaDeEntrega({ buscar: async () => [] }, CORACAO), await carregarGuiaDeEntrega({ buscar: async () => [t("Outro", "x")] }, CORACAO)]) {
      expect(semGuia).toContain("COMPRA CONFIRMADA PELO SISTEMA");
      expect(semGuia).toContain("NÃO peça comprovante");
      expect(semGuia).toContain("NÃO invente o passo a passo");
      expect(semGuia).not.toContain("MATERIAL DE ENTREGA");
    }
  });

  it("propaga a falha da busca — quem chama decide (o turno a captura e segue)", async () => {
    await expect(
      carregarGuiaDeEntrega({ buscar: async () => Promise.reject(new Error("embed fora")) }, CORACAO),
    ).rejects.toThrow("embed fora");
  });
});

describe("a fiação no turno", () => {
  it("o turno anexa o guia da entrega ao prompt, depois do bloco de preço, quando o contato pagou", async () => {
    const { readFileSync } = await import("node:fs");
    const turno = readFileSync("lib/agent-engine/agent/inbound-turn.ts", "utf8");
    expect(turno).toContain("trabalhoPagoDasTags(openingContext.context.contact.tags, produtosRecentesDoLivro)");
    expect(turno).toContain("carregarGuiaDeEntrega(");
    // A ordem mora em `blocos-do-turno.ts` (o guia vem DEPOIS do preço); a ligação de cada chave ao seu
    // bloco é afirmada por inteiro em `blocos-do-turno.test.ts`. Aqui só o que é DESTE guia.
    expect(BLOCOS_DO_TURNO.indexOf("preco")).toBeLessThan(BLOCOS_DO_TURNO.indexOf("entrega"));
    expect(turno).toContain("entrega: blocoDaEntrega");
    // a falha da busca não derruba o turno
    expect(turno).toContain("guia de entrega indisponível");
  });
});

describe("guia lido pelo nome quando a busca não devolve nada", () => {
  it("⭐ o caso medido: a busca falha (provedor sem crédito) e o guia do trabalho pago vem pelo nome", async () => {
    const avisos: string[] = [];
    const pedidos: string[] = [];
    const bloco = await carregarGuiaDeEntrega(
      {
        buscar: async () => [],
        lerPorNome: async (nome, comecaCom) => {
          pedidos.push(`${nome}|${comecaCom}`);
          if (nome === "Entregável: Abertura do Coração" && !comecaCom) return [{ content: "PASSO 1 do coração", source_name: nome }];
          if (nome === "Entregável: regras gerais") return [{ content: "REGRA GERAL", source_name: "Entregável: regras gerais e como montar" }];
          return [];
        },
        avisar: (m) => avisos.push(m),
      },
      CORACAO,
    );
    expect(bloco).toContain("MATERIAL DE ENTREGA");
    expect(bloco).toContain("PASSO 1 do coração");
    expect(bloco).toContain("REGRA GERAL");
    expect(bloco).toContain("NÃO peça comprovante");
    expect(pedidos).toContain("Entregável: Abertura do Coração|false");
    expect(avisos).toEqual(["guia de entrega lido pelo nome: a busca não devolveu o material"]);
  });

  it("quando a busca traz o guia, a leitura pelo nome não roda", async () => {
    const lerPorNome = vi.fn(async () => []);
    const bloco = await carregarGuiaDeEntrega(
      { buscar: async () => [{ content: "GUIA DA BUSCA", source_name: "Entregável: Abertura do Coração" }], lerPorNome },
      CORACAO,
    );
    expect(bloco).toContain("GUIA DA BUSCA");
    expect(lerPorNome).not.toHaveBeenCalled();
  });
});

describe("guiaDoProdutoDoCatalogo — produto do catálogo entregue na conversa usa o material dele", () => {
  it("entrega na conversa vira o guia \"Entregável: <nome>\"", async () => {
    const g = guiaDoProdutoDoCatalogo({ nome: " Lua Nova do mês ", entrega: "conversa" });
    expect(g).toEqual({ slug: "Lua Nova do mês", nome: "Lua Nova do mês" });
    const buscar = vi.fn(async (q: string) =>
      q.includes("regras gerais") ? [] : [{ source_name: "Entregável: Lua Nova do mês", content: "GUIA: louro na porta" }],
    );
    expect(await carregarGuiaDeEntrega({ buscar }, g!)).toContain("GUIA: louro na porta");
  });

  it("material pronto (fluxo de entrega) ou sem produto não tem guia", () => {
    expect(guiaDoProdutoDoCatalogo({ nome: "Oração dos Sonhos", entrega: "material" })).toBeNull();
    expect(guiaDoProdutoDoCatalogo(null)).toBeNull();
  });
});

describe("comLinksDoCatalogo — a oferta do catálogo é cobrada pela chave/provedor, não pelo link externo", () => {
  it("o link do produto ativo do catálogo vira link conhecido, com o valor e o nome dele", async () => {
    const { comLinksDoCatalogo, linksDePagamentoDaConfig, linkDePagamentoNoCorpo } = await import("@/lib/pagamentos/pix-na-conversa");
    const pricing = { steps: [], list_price_cents: 6000 } as never;
    const catalogo = {
      produtos: [
        { nome: "Lua Nova do mês", link: "https://pay.example/lua", preco_cents: 2700, ativo: true },
        { nome: "Desligado", link: "https://pay.example/off", preco_cents: 1000, ativo: false },
      ],
    };
    const links = linksDePagamentoDaConfig(comLinksDoCatalogo(pricing, catalogo));
    expect(links).toEqual([{ url: "https://pay.example/lua", valorCentavos: 2700, produto: "Lua Nova do mês" }]);
    expect(linkDePagamentoNoCorpo("paga aqui https://pay.example/lua", links)?.produto).toBe("Lua Nova do mês");
    expect(comLinksDoCatalogo(pricing, null)).toBe(pricing);
  });
});

describe("blocoDaEntregaDaEntrada — quem pagou só a entrada recebe a primeira noite", () => {
  it("sem restante em aberto, nada muda", () => {
    expect(blocoDaEntregaDaEntrada(null)).toBe("");
  });

  it("com restante, só a primeira etapa e o restante no lugar das outras", () => {
    const b = blocoDaEntregaDaEntrada(8000);
    expect(b).toContain("RESTANTE DE R$ 80 EM ABERTO");
    expect(b).toContain("apenas a PRIMEIRA etapa");
    expect(b).toContain("NÃO passe a segunda nem a terceira etapa");
  });
});
