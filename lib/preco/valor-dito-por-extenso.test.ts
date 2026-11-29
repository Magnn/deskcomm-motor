import { describe, expect, it } from "vitest";
import { entradaImediata, valorEmAlgarismos, valorQueAPessoaTem } from "./estado-da-negociacao";

const preco = { direction: "outbound" as const, body: "O seu trabalho completo é *R$ 130*, uma vez só." };
const ela = (body: string) => ({ direction: "inbound" as const, body });
const cig = (body: string) => ({ direction: "outbound" as const, body });

describe("valor dito do jeito que a pessoa escreve", () => {
  it("normaliza por extenso e centavo solto", () => {
    expect(valorEmAlgarismos("E trinta Reais")).toBe("E 30 Reais");
    expect(valorEmAlgarismos("consigo vinte e cinco")).toBe("consigo 25");
    expect(valorEmAlgarismos("Consigo 20: 00 reais hoje")).toBe("Consigo 20,00 reais hoje");
    expect(valorEmAlgarismos("tenho cem")).toBe("tenho 100");
  });

  it("'Consigo 20: 00 reais hoje' é R$ 20, não R$ 0 (caso real de 28/11)", () => {
    expect(valorQueAPessoaTem([preco, ela("Consigo 20: 00 reais hoje")])).toBe(2000);
  });

  it("'E trinta Reais' é R$ 30", () => {
    expect(valorQueAPessoaTem([preco, cig("Quanto você consegue hoje: 30, 50 ou 80?"), ela("E trinta Reais")])).toBe(3000);
  });

  it("idade e prazo por extenso seguem fora", () => {
    expect(valorQueAPessoaTem([preco, ela("tenho trinta anos")])).toBeNull();
    expect(valorQueAPessoaTem([preco, ela("pago em trinta dias")])).toBeNull();
  });

  // Casos reais de 27–29/11, achados pela vigia e pelo pente fino: a agente respondeu "não fecha" com mínimo de R$ 10.
  it("⭐ 'o restante tenho 20,00 reais na conta' é R$ 20 — o restante ali é o que ficaria pesado, não o valor", () => {
    const conversa = [preco, cig("Quanto você consegue hoje: 30, 50 ou 80?"), ela("Esse mês está complicado depois vai ficar muito o restante tenho 20,00 reais na conta")];
    expect(valorQueAPessoaTem(conversa)).toBe(2000);
  });

  it("⭐ 'Te pago os trinta' é R$ 30, e 'Se conseguir fazer uns 12' é R$ 12", () => {
    expect(valorQueAPessoaTem([preco, ela("Pode ser hj / Te pago os trinta")])).toBe(3000);
    expect(valorQueAPessoaTem([preco, ela("Se conseguir fazer uns 12 pode abrir a pergunta")])).toBe(1200);
  });

  it("o que ela TINHA não é o que tem: 'Eu tinha 20 reais e comprei o teste' fica fora", () => {
    expect(valorQueAPessoaTem([preco, ela("Eu tinha 20 reais e comprei o teste de gravidez da farmacia")])).toBeNull();
  });

  it("o restante prometido para depois segue fora (caso de 09/11)", () => {
    expect(valorQueAPessoaTem([preco, ela("O restante posso pagar 100 no final do mês")])).toBeNull();
  });

  it("com mínimo de R$ 10, a entrada fecha nos R$ 20 e nos R$ 30", () => {
    const pricing = { list_price_cents: 13000, steps: [{ price_cents: 10000 }, { price_cents: 6000 }, { price_cents: 5000 }], min_down_payment_cents: 1000 };
    const conversa = [preco, cig("Quanto você consegue hoje: 30, 50 ou 80?"), ela("Mas eu não tenho esse dinheiro disponível hoje"), cig("Fica bom começar com 50 hoje?"), ela("Consigo 20: 00 reais hoje")];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(entradaImediata(pricing as any, conversa)).toEqual({ entradaCents: 2000, restanteCents: 11000 });
    const depois = [...conversa, cig("20 não fecha a entrada."), ela("E trinta Reais")];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(entradaImediata(pricing as any, depois)?.entradaCents).toBe(3000);
  });
});
