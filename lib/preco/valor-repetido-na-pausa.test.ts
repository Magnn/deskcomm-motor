import { describe, expect, it } from "vitest";

import { ehAdiamento, valorRepetidoNaPausa } from "./valor-repetido-na-pausa";

const agora = new Date("2026-12-13T19:00:00Z");
const em = (min: number) => new Date(agora.getTime() - min * 60_000).toISOString();
const dela = (body: string, min: number) => ({ direction: "inbound", body, sent_at: em(min) });
const cigana = (body: string, min: number) => ({ direction: "outbound", body, sent_at: em(min) });

describe("ehAdiamento", () => {
  it.each(["Vamos deixar pra dps", "Porque não recebi", "quando eu receber te chamo", "só no sábado", "mês que vem", "ESSA SEMANA EU VOU PREPARAR", "Estou sem crédito no momento"])(
    "pega: %s",
    (t) => expect(ehAdiamento(t)).toBe(true),
  );
  it.each(["Quero minha leitura de cartas!", "Ok", "sim, quero", "Tudo quero ser feliz"])("não pega: %s", (t) => expect(ehAdiamento(t)).toBe(false));
});

describe("valorRepetidoNaPausa", () => {
  // Letícia, 13/12: o caso que originou a regra.
  const leticia = [
    cigana("É *R$ 50*, uma vez só. Quer que eu abra?", 30),
    dela("Vamos deixar pra dps", 28),
    dela("Porque não recebi", 28),
    cigana("Então a leitura fica guardada pra quando você receber, no mesmo valor de *R$ 50*.", 27),
    dela("Só final de mês", 10),
    dela("Ok", 9),
  ];

  it("a primeira lembrança depois do adiamento passa", () => {
    expect(valorRepetidoNaPausa(leticia.slice(0, 3), "Fica guardada no mesmo valor de *R$ 50*.", [], agora)).toBeNull();
  });
  it("a segunda é recusada", () => {
    expect(valorRepetidoNaPausa(leticia, "Quando o dinheiro entrar, eu abro a Leitura Completa por *R$ 50*.", [], agora)).toBe(50);
  });
  it("balão já enviado neste turno conta como dito", () => {
    expect(valorRepetidoNaPausa(leticia.slice(0, 3), "por *R$ 50*", ["guardo no mesmo *R$ 50*"], agora)).toBe(50);
  });
  it("valor novo (a oferta menor) passa", () => {
    expect(valorRepetidoNaPausa(leticia, "Se quiser algo agora, a Pergunta é *R$ 27*.", [], agora)).toBeNull();
  });
  it("se ela perguntar o valor depois, pode dizer", () => {
    expect(valorRepetidoNaPausa([...leticia, dela("quanto era mesmo?", 1)], "É *R$ 50*.", [], agora)).toBeNull();
  });
  it("sem pausa, nada", () => {
    expect(valorRepetidoNaPausa([cigana("É *R$ 50*", 5), dela("hmm", 4)], "É *R$ 50*", [], agora)).toBeNull();
  });
  it("pausa de mais de 24 h não conta", () => {
    expect(valorRepetidoNaPausa([dela("sem dinheiro", 26 * 60), cigana("R$ 50", 25 * 60)], "R$ 50", [], agora)).toBeNull();
  });
});
