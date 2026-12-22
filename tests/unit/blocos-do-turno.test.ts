import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  BLOCOS_DO_SYSTEM,
  BLOCOS_DO_TURNO,
  comporSystemDoTurno as comporSoOSystem,
  instrucoesDoTurno,
  type BlocosDoTurno,
} from "@/lib/agent-engine/agent/blocos-do-turno";

/**
 * A fila inteira, como o modelo a lê: o system (base) seguido das instruções do turno. Desde 21/12/2026 as duas
 * partes vão em lugares diferentes do pedido (a conversa entra entre elas, pelo cache), mas a ORDEM da fila é a
 * mesma — e é ela que estes testes afirmam.
 */
const comporSystemDoTurno = (system: string, blocos: BlocosDoTurno): string => comporSoOSystem(system, blocos) + instrucoesDoTurno(blocos);

/**
 * A fila de blocos do system do turno: a ORDEM é dado (`BLOCOS_DO_TURNO`) e é
 * afirmada aqui sobre a FUNÇÃO — não sobre o texto de `inbound-turn.ts`, que é o
 * que fazia cada bloco novo quebrar dois testes que fixavam a linha inteira.
 * A única leitura de código-fonte é a de FIAÇÃO: que cada chave recebe o texto
 * do bloco certo.
 */

/** Um valor que se acha no resultado: `[nome]`, para conferir a posição de cada um. */
const sentinela = (nome: string): string => `[${nome}]`;

const todos = (): BlocosDoTurno =>
  Object.fromEntries(BLOCOS_DO_TURNO.map((n) => [n, sentinela(n)])) as BlocosDoTurno;

describe("comporSystemDoTurno", () => {
  it("põe a base primeiro e cada bloco depois, na ordem da fila", () => {
    const texto = comporSystemDoTurno("BASE", todos());
    expect(texto).toBe("BASE" + BLOCOS_DO_TURNO.map(sentinela).join(""));
  });

  it("produz EXATAMENTE o que a linha antiga de inbound-turn.ts produzia (refactor sem efeito)", () => {
    // Caracterização: a expressão que este módulo substituiu, escrita por extenso, contra a função — em
    // todas as combinações de bloco presente/ausente (2^14), com textos que têm quebra de linha, `${}` e
    // acento, que é o que um bloco real carrega. Se este teste um dia divergir, o system dos agentes em
    // produção mudou de texto sem ninguém ter decidido. (Estilo, identidade, oferta, objeções, fluxo,
    // limites e consciência entraram depois: a expressão "antiga" aqui é a fila decidida, escrita por extenso.)
    const textos = {
      identidade: "\n\nIDENTIDADE E TOM — você é a Ana\n",
      oferta: "\n\nOFERTA — use SÓ estes fatos ${z}\n",
      consciencia: "\n\nCONSCIÊNCIA DO LEAD — nível ${c}\n",
      objecoes: "\n\nOBJEÇÕES — responda no sentido de ${w}\n",
      catalogo: "\n\nCOBRANÇAS À PARTE ${e}\n",
      anuncio: "\n\nCONTEXTO DO ANÚNCIO ${x}\n",
      estilo: '\n\nVARIAÇÃO DE ESTILO — não abra com "Entendi"\n',
      fluxo: "\n\nFLUXO — objetivo da etapa ${f}\n",
      leitura: "\n\nLEITURA — REVELE A CARTA 2 DE 3\n",
      preco: "\n\nPREÇO: R$ 130\n",
      combinado: "\n\nRETORNO COMBINADO ${r}\n",
      entrega: "\n\nGUIA DA ENTREGA ${y}\n",
      atropelo: "\n\nA PESSOA ESCREVEU DE NOVO ${a}\n",
      limites: "\n\nLIMITES — nunca diga ${k}\n",
    };
    for (let mascara = 0; mascara < 16384; mascara++) {
      const b = {
        identidade: mascara & 1 ? textos.identidade : "",
        oferta: mascara & 2 ? textos.oferta : "",
        consciencia: mascara & 4 ? textos.consciencia : "",
        objecoes: mascara & 8 ? textos.objecoes : "",
        anuncio: mascara & 16 ? textos.anuncio : "",
        estilo: mascara & 32 ? textos.estilo : "",
        fluxo: mascara & 64 ? textos.fluxo : "",
        leitura: mascara & 128 ? textos.leitura : "",
        preco: mascara & 256 ? textos.preco : "",
        entrega: mascara & 512 ? textos.entrega : "",
        limites: mascara & 1024 ? textos.limites : "",
        combinado: mascara & 2048 ? textos.combinado : "",
        atropelo: mascara & 4096 ? textos.atropelo : "",
        catalogo: mascara & 8192 ? textos.catalogo : "",
      };
      const antiga = `BASE${b.identidade}${b.oferta}${b.consciencia}${b.objecoes}${b.catalogo}${b.anuncio}${b.estilo}${b.fluxo}${b.leitura}${b.preco}${b.combinado}${b.entrega}${b.atropelo}${b.limites}`;
      expect(comporSystemDoTurno("BASE", b), `combinação ${mascara}`).toBe(antiga);
    }
  });

  it("bloco vazio some, e sem nenhum bloco o system sai idêntico (prefixo cacheável intacto)", () => {
    const vazios = Object.fromEntries(BLOCOS_DO_TURNO.map((n) => [n, ""])) as BlocosDoTurno;
    expect(comporSystemDoTurno("BASE", vazios)).toBe("BASE");
    expect(comporSystemDoTurno("BASE", { ...vazios, preco: "P" })).toBe("BASEP");
  });

  it("um bloco só entra no lugar da fila, qualquer que seja a combinação dos outros", () => {
    // O bloco de preço vem depois da leitura e antes da entrega mesmo quando o do anúncio some.
    const texto = comporSystemDoTurno("B", { ...todos(), anuncio: "" });
    expect(texto.indexOf(sentinela("leitura"))).toBeLessThan(texto.indexOf(sentinela("preco")));
    expect(texto.indexOf(sentinela("preco"))).toBeLessThan(texto.indexOf(sentinela("entrega")));
  });
});

describe("a fila BLOCOS_DO_TURNO", () => {
  it("é a ordem decidida: identidade, anúncio e estilo abrem; leitura, preço e entrega seguem o funil", () => {
    // Trocar a ordem muda quem vence num conflito — o modelo pesa mais o que vem por último. É decisão
    // de produto: se este teste precisar mudar, mude junto o comentário de `blocos-do-turno.ts`.
    expect([...BLOCOS_DO_TURNO]).toEqual(["identidade", "oferta", "consciencia", "objecoes", "catalogo", "anuncio", "estilo", "fluxo", "leitura", "preco", "combinado", "entrega", "atropelo", "limites"]);
  });

  it("os limites do dono fecham a fila: a proibição vence o funil (leitura, preço e entrega), e não o contrário", () => {
    // O modelo pesa mais o que vem por último. Se um limite ("nunca diga X") conflita com o que o funil manda,
    // o limite tem de ganhar — então ele é o ÚLTIMO bloco, depois dos três diretivos.
    expect(BLOCOS_DO_TURNO.at(-1)).toBe("limites");
    const texto = comporSystemDoTurno("B", todos());
    for (const diretivo of ["leitura", "preco", "entrega"]) {
      expect(texto.indexOf(sentinela(diretivo))).toBeLessThan(texto.indexOf(sentinela("limites")));
    }
  });

  it("o catálogo (igual para toda pessoa) vem antes de tudo que muda a cada turno: é o que o provedor lê do cache", () => {
    const texto = comporSystemDoTurno("B", todos());
    for (const variavel of ["anuncio", "estilo", "fluxo", "leitura", "preco", "combinado", "entrega", "atropelo"]) {
      expect(texto.indexOf(sentinela("catalogo"))).toBeLessThan(texto.indexOf(sentinela(variavel)));
    }
  });

  it("⭐ no system vão só os blocos de base, e eles são o COMEÇO da fila (a ordem não muda ao dividir)", () => {
    expect([...BLOCOS_DO_TURNO.slice(0, BLOCOS_DO_SYSTEM.length)]).toEqual([...BLOCOS_DO_SYSTEM]);
    const b = todos();
    expect(comporSoOSystem("B", b)).toBe("B" + BLOCOS_DO_SYSTEM.map(sentinela).join(""));
    expect(instrucoesDoTurno(b)).toBe(BLOCOS_DO_TURNO.filter((n) => !(BLOCOS_DO_SYSTEM as readonly string[]).includes(n)).map(sentinela).join(""));
  });

  it("os blocos que mudam a cada turno NÃO vão no system (senão a conversa, que vem depois, perde o cache)", () => {
    const system = comporSoOSystem("B", todos());
    for (const variavel of ["anuncio", "estilo", "leitura", "preco", "atropelo", "limites"]) {
      expect(system).not.toContain(sentinela(variavel));
    }
  });

  it("não repete nome (um bloco duplicado seria anexado duas vezes)", () => {
    expect(new Set(BLOCOS_DO_TURNO).size).toBe(BLOCOS_DO_TURNO.length);
  });
});

describe("a fiação no turno", () => {
  const turno = readFileSync("lib/agent-engine/agent/inbound-turn.ts", "utf8");

  /** As chaves passadas a `comporSystemDoTurno(system, { chave: variavel, … })`, como aparecem no código. */
  function chavesDaChamada(): Record<string, string> {
    const chamada = /const blocosDoTurno: BlocosDoTurno = \{([^}]*)\};/.exec(turno);
    if (chamada === null) {
      throw new Error("inbound-turn.ts não monta `const blocosDoTurno: BlocosDoTurno = { … }` — a sonda ficou cega");
    }
    return Object.fromEntries([...chamada[1]!.matchAll(/(\w+)\s*:\s*(\w+)/g)].map((m) => [m[1]!, m[2]!]));
  }

  it("chama a composição uma vez e usa o resultado como system dos dois caminhos do modelo", () => {
    expect(turno.match(/comporSystemDoTurno\(system, blocosDoTurno\)/g)).toHaveLength(1);
    expect(turno.match(/instrucoesDoTurno\(blocosDoTurno\)/g)).toHaveLength(1);
    expect(turno.match(/system: systemDoTurno,/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it("cada chave da fila recebe o texto do SEU bloco (e nenhuma a mais, nenhuma a menos)", () => {
    expect(chavesDaChamada()).toEqual({
      identidade: "blocoDeIdentidadeDoTurno",
      oferta: "blocoDeOfertaDoTurno",
      consciencia: "blocoDeConscienciaDoTurno",
      objecoes: "blocoDeObjecoesDoTurno",
      catalogo: "blocoDoCatalogoDoTurno",
      anuncio: "blocoDoAnuncioDoTurno",
      estilo: "blocoDeVariacaoDoTurno",
      fluxo: "blocoDoFluxoDoTurno",
      leitura: "blocoDaLeituraDoTurno",
      preco: "blocoDePrecoDoTurno",
      combinado: "blocoDoCombinadoDoTurno",
      entrega: "blocoDaEntrega",
      atropelo: "blocoDoAtropeloDoTurno",
      limites: "blocoDeLimitesDoTurno",
    });
    expect(Object.keys(chavesDaChamada()).sort()).toEqual([...BLOCOS_DO_TURNO].sort());
  });

  it("nenhum bloco é anexado ao system por fora da fila (concatenação solta reabriria a ordem)", () => {
    expect(turno).not.toMatch(/\$\{system\}\$\{/);
    expect(turno).not.toMatch(/system\s*\+\s*bloco/);
  });
});
