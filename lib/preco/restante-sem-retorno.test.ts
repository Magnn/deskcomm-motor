import { describe, expect, it } from "vitest";

import { anunciaRestantePago, entradaDitaNaConversa, restanteSemRetorno } from "./restante";

const TRABALHOS = ["Abertura do Coração", "Limpeza e Proteção"];
const DEGRAUS = [10000, 6000, 5000];
const c = (produto: string | null, centavos: number, extra: string | null = null) => ({ produto, centavos, extra });

describe("restante de quem pagou a entrada sem dia marcado (09/12/2026)", () => {
  it("⭐ entrada de 30 num trabalho de 130 deixa 100 em aberto", () => {
    expect(restanteSemRetorno([c("Abertura do Coração", 3000)], TRABALHOS, 13000, DEGRAUS)).toBe(10000);
    expect(restanteSemRetorno([c("Trabalho espiritual", 3000)], TRABALHOS, 13000, DEGRAUS)).toBe(10000);
  });
  it("valor de degrau é venda fechada, e o valor cheio não deixa restante", () => {
    expect(restanteSemRetorno([c("Abertura do Coração", 6000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
    expect(restanteSemRetorno([c("Abertura do Coração", 13000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
  });
  it("entrada mais Pix avulso que completa, ou o Pix do restante, quitam", () => {
    expect(restanteSemRetorno([c("Abertura do Coração", 3000), c("Pix pela chave (ver o que liberar)", 10000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
    expect(restanteSemRetorno([c("Abertura do Coração", 3000), c(null, 10000, "restante")], TRABALHOS, 13000, DEGRAUS)).toBeNull();
  });
  it("⭐ o Pix do restante pago em partes desconta, e o restante segue em aberto até fechar (Raimunda, 09/12)", () => {
    expect(restanteSemRetorno([c("Abertura do Coração", 3000), c("Restante do trabalho", 3000, "restante")], TRABALHOS, 13000, DEGRAUS)).toBe(7000);
    expect(restanteSemRetorno([c("Abertura do Coração", 3000), c(null, 3000, "restante"), c(null, 7000, "restante")], TRABALHOS, 13000, DEGRAUS)).toBeNull();
  });
  it("⭐ quem só comprou produto avulso não deve restante de trabalho", () => {
    expect(restanteSemRetorno([c("Oração dos Sonhos", 3500)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
    expect(restanteSemRetorno([c("Pix pela chave (ver o que liberar)", 3000)], TRABALHOS, 13000, DEGRAUS)).toBeNull();
  });
});

describe("entrada dita na conversa e restante anunciado (21/12/2026)", () => {
  const out = (body: string) => ({ direction: "outbound", body });
  it("⭐ Pedro: a conversa chamou os R$ 50 de entrada, então o degrau não fecha a venda", () => {
    const falas = [out("Pedro, eu tenho uma entrada de *R$ 50* pra você começar hoje: com ela eu já firmo o seu nome e te passo a primeira noite. Ficam *R$ 80* de restante pra acertar depois.")];
    expect(entradaDitaNaConversa(falas)).toBe(true);
    expect(restanteSemRetorno([c("Abertura do Coração", 5000)], TRABALHOS, 13000, entradaDitaNaConversa(falas) ? [] : DEGRAUS)).toBe(8000);
    expect(entradaDitaNaConversa([out("Pra pagar no Pix (*R$ 65 (Entrada)*): 1. Toque e segure…")])).toBe(true);
  });
  it("o degrau vendido como valor fechado não vira entrada", () => {
    expect(entradaDitaNaConversa([out("Consigo fazer por *R$ 50*, uma vez só. Te mando a chave?"), { direction: "inbound", body: "dou a entrada e o restante depois?" }])).toBe(false);
  });
  it("⭐ Carmen: 'o pagamento do restante caiu' é anúncio; a espera não é", () => {
    expect(anunciaRestantePago("Carmen, o seu pagamento do restante caiu aqui e está tudo certo.")).toBe(true);
    expect(anunciaRestantePago("Recebi o seu restante, meu bem, está tudo certo.")).toBe(true);
    for (const f of [
      "Se quiser, a segunda noite já está de pé pra quando você acertar o restante de R$ 65.",
      "A segunda noite e o fechamento chegam quando o restante de R$ 100 for pago.",
      "O restante ainda não caiu aqui, meu bem.",
      "Fica combinado: o restante de R$ 120 no dia 29.",
    ]) expect(anunciaRestantePago(f), f).toBe(false);
  });
});
