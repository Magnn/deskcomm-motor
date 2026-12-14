// tests/unit/agent-split-message.test.ts
import { describe, expect, it } from "vitest";

import { MAXIMO_DE_BOLHAS, splitForSend, splitIntoBubbles } from "@/lib/agent-engine/agent/split-message";

describe("splitIntoBubbles", () => {
  it("texto curto vira uma bolha só (trim)", () => {
    expect(splitIntoBubbles("  Olá, tudo bem?  ", 600)).toEqual(["Olá, tudo bem?"]);
  });
  it("vazio/whitespace → []", () => {
    expect(splitIntoBubbles("", 600)).toEqual([]);
    expect(splitIntoBubbles("   \n  ", 600)).toEqual([]);
  });
  it("quebra por parágrafo quando cabe", () => {
    const out = splitIntoBubbles("Primeiro parágrafo.\n\nSegundo parágrafo.", 30);
    expect(out).toEqual(["Primeiro parágrafo.", "Segundo parágrafo."]);
  });
  it("nenhuma bolha excede maxChars (quebra por sentença)", () => {
    const text = "Oi! Como você está hoje? Queria falar do seu pedido. Ele já saiu para entrega.";
    const out = splitIntoBubbles(text, 30);
    expect(out.every((b) => b.length <= 30)).toBe(true);
    expect(out.join(" ")).toContain("pedido");
  });
  it("junta sentenças curtas adjacentes até o teto", () => {
    const out = splitIntoBubbles("Oi. Tudo bem? Beleza.", 100);
    expect(out).toHaveLength(1); // tudo cabe em 100
  });
  it("palavra única maior que o teto vai sozinha (não corta no meio)", () => {
    const big = "a".repeat(50);
    const out = splitIntoBubbles(`curto ${big} fim`, 20);
    expect(out).toContain(big);
    expect(out.every((b) => b.length > 0)).toBe(true);
  });
  it("não perde texto quando o ponto não é seguido de espaço (preço decimal)", () => {
    const out = splitIntoBubbles(
      "Seu pedido de R$149.90 já saiu para entrega hoje as 14h no bairro central.",
      30,
    );
    expect(out.join(" ")).toContain("Seu pedido");
    expect(out.join(" ")).toContain("149");
    expect(out.join(" ")).toContain("central");
  });

  it("nunca parte um valor em reais no separador de milhar (R$ 10.990) entre bolhas", () => {
    // Bug real em produção (2026-09-04): "R$ 10.990" virava bolha "R$ 10." + bolha
    // "990 no cartão…" — o cliente que via só a primeira lia "R$ 10" como o
    // preço de uma moto de R$ 10.990.
    const out = splitIntoBubbles(
      "Temos a DT3 por R$ 9.990 à vista no Pix ou R$ 10.990 no cartão em até 12x sem juros.",
      40,
    );
    for (const bubble of out) {
      expect(bubble).not.toMatch(/\d\.\s*$/); // nenhuma bolha termina em "dígito."
    }
    expect(out.join(" ")).toContain("10.990");
    expect(out.join(" ")).toContain("9.990");
  });

  it("não insere espaço espúrio dentro de um valor em reais (R$ 7. 990)", () => {
    const out = splitIntoBubbles("O valor é R$ 7.990 à vista no Pix.", 30);
    expect(out.join(" ")).not.toContain("7. 990");
    expect(out.join(" ")).toContain("7.990");
  });
});

describe("teto de bolhas por resposta", () => {
  const frases = Array.from({ length: 12 }, (_, i) => `Esta é a frase número ${i + 1} da resposta longa.`);
  const longa = frases.join(" ");

  it("resposta longa nunca passa de três bolhas, e nenhum texto se perde", () => {
    // Sem o teto, o mesmo corpo com bolha de 80 vira rajada.
    expect(splitIntoBubbles(longa, 80).length).toBeGreaterThan(MAXIMO_DE_BOLHAS);

    const bolhas = splitForSend(longa, true, 80);
    expect(bolhas.length).toBeLessThanOrEqual(MAXIMO_DE_BOLHAS);
    expect(bolhas.join(" ")).toBe(longa);
  });

  it("resposta que já cabe no teto sai com o corte de sempre", () => {
    const curta = ["Oi! Tudo bem?", "Posso te ajudar com isso agora."].join(String.fromCharCode(10, 10));
    expect(splitForSend(curta, true, 20)).toEqual(splitIntoBubbles(curta, 20));
  });

  it("com as bolhas desligadas, continua uma mensagem só", () => {
    expect(splitForSend(longa, false, 80)).toEqual([longa]);
  });
});

describe("a chave Pix vai sozinha no balão", () => {
  const instrucao = "Pra pagar no Pix (*R$ 60,00*):\n1. Toque e segure na chave da próxima mensagem e escolha *Copiar*.\n2. No app do seu banco, entre em *Pix* e escolha *Pagar com chave* ou *Transferir*.\n3. Cole a chave, confira o nome *Fulano de Tal*, coloque o valor *R$ 60,00* e confirme.";
  const comprovante = "Assim que fizer, me manda o comprovante aqui, que esse eu confiro à mão.";

  it.each(["+5569900000000", "62917956000100", "pix@exemplo.com.br", "123e4567-e89b-12d3-a456-426614174000"])("%s não cola na frase vizinha", (chave) => {
    for (const limite of [200, 600, 2000]) {
      const baloes = splitIntoBubbles(`${instrucao}\n\n${chave}\n\n${comprovante}`, limite);
      expect(baloes).toContain(chave);
    }
  });

  it("a cobrança inteira chega em três balões, com a chave no do meio, em qualquer modo de envio", () => {
    const corpo = `${instrucao}

+5569900000000

${comprovante}

Se preferir pagar no cartão, é por este link: https://buy.exemplo.com/abc`;
    for (const ligado of [true, false]) {
      const baloes = splitForSend(corpo, ligado, 200);
      expect(baloes).toHaveLength(3);
      expect(baloes[1]).toBe("+5569900000000");
    }
  });

  it("frase que só cita um número continua junto do resto", () => {
    expect(splitIntoBubbles("Meu número é +5569900000000.\n\nMe chama lá.", 200)).toEqual(["Meu número é +5569900000000.\n\nMe chama lá."]);
  });
});

describe("splitIntoBubbles — link não se parte no ponto do domínio (14/12/2026)", () => {
  it("o link do app chega inteiro, mesmo quando o parágrafo é cortado em frases", () => {
    const link = "https://acassia.tech/c/cigana-esmeralda/entrar/9jv2WJtYuoXwOCFvb7PYNap32vmmagKemEO9Gpyrqrc";
    const corpo = `Daqui pra frente, me chama pelo seu app, que é por lá que eu te acompanho de pertinho e fica tudo guardado, o que você comprou e cada etapa. É só tocar e me escrever por lá: ${link}`;
    const bolhas = splitIntoBubbles(corpo, 120);
    expect(bolhas.join(" ")).toContain(link);
    expect(bolhas.some((b) => b.includes("acassia. tech"))).toBe(false);
  });
});
