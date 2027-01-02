import { describe, expect, it } from "vitest";

import { chaveSemSim, deuSinalDeCompra } from "./chave-sem-sim";

const dela = (body: string) => ({ direction: "inbound", body });
const nossa = (body: string) => ({ direction: "outbound", body });
const CAMINHOS = nossa("Se esse peso saísse das suas costas, qual seria a primeira coisa que você voltaria a fazer da sua vida?");
const POSSO = nossa("É *R$ 130*. Posso te mandar a chave do Pix pra você entrar na firmeza de hoje?");
const LINKS = [{ url: "https://pay.exemplo.com/abc_1" }];
const COBRA = "Aqui o seu trabalho é *R$ 130*.\n\nhttps://pay.exemplo.com/abc_1\n\nConseguiu copiar a chave?";

describe("a chave do trabalho só sai depois do sim (falas reais de 23 a 27/12/2026)", () => {
  it.each([
    "Viver em paz", "obrigada", "Faz total sentido", "Desatar esse nó", "E minha filha", "Quero resolver essa situação",
    "Mais eu quero ele", "Eu só queria meu casamento de volta", "Ele nunca me deu valor", "Com tudo que passo", "Ok",
    "Deixar sair o pagamento viu q faço sim", "Vou pensar te retorno", "Não sei se quero ele mais", "Verdade", "?",
  ])("sem sinal, não cobra: %s", (fala) => {
    expect(chaveSemSim(COBRA, [CAMINHOS, dela(fala)], LINKS)).toMatch(/NÃO foi enviada/);
  });

  it.each([
    "Sim", "A sim", "Quero sim", "Quero, firme hoje", "Quero", "Pode mandar", "Vai fazer pra mim", "Pix", "Manda o pix",
    "Qual o valor", "Ata! Qual o valor?", "E kuanto fica e si tem garantia", "no cartão", "Como eu pago?", "quanto é",
  ])("com sinal, cobra: %s", (fala) => {
    expect(chaveSemSim(COBRA, [CAMINHOS, dela(fala)], LINKS)).toBeNull();
  });

  it("a primeira pergunta de fechar é a do roteiro: a trava não impõe a frase dela (teste da pergunta da dúvida, 01/01/2027)", () => {
    expect(chaveSemSim(COBRA, [CAMINHOS, dela("Viver em paz")], LINKS)).toMatch(/termine com a pergunta que o seu roteiro manda/);
  });

  it("⭐ Isabella: 'ainda n' e 'obrigada' depois da pergunta não é sim", () => {
    expect(deuSinalDeCompra([POSSO, dela("ainda n"), dela("obrigada")])).toBe(false);
    expect(chaveSemSim(COBRA, [POSSO, dela("ainda n"), dela("obrigada")], LINKS)).toContain("Prefere no Pix ou no cartão?");
  });

  it("'ok' e 👍 são sim quando respondem à pergunta do Pix, inclusive com fala nossa por cima", () => {
    expect(deuSinalDeCompra([POSSO, dela("ok")])).toBe(true);
    expect(deuSinalDeCompra([POSSO, dela('[reação: 👍 à mensagem "É *R$ 130*. Posso te mandar a chave"]')])).toBe(true);
    // ❤️ na pergunta não é sim: a reação cita a nossa mensagem, e a palavra "Pix" ali é nossa.
    expect(deuSinalDeCompra([POSSO, dela('[reação: ❤️ à mensagem "Posso te mandar a chave do Pix"]')])).toBe(false);
    expect(deuSinalDeCompra([POSSO, dela("ok"), nossa("[depoimento de cliente]")])).toBe(true);
  });

  it("vale a fala mais nova: o não depois do sim segura, o sim depois do não libera", () => {
    expect(deuSinalDeCompra([POSSO, dela("quero"), dela("mas não tenho dinheiro")])).toBe(false);
    expect(deuSinalDeCompra([POSSO, dela("não tenho dinheiro"), dela("manda a chave que eu dou um jeito")])).toBe(true);
  });

  it("resposta sem link e chave que já saiu antes passam", () => {
    expect(chaveSemSim("É *R$ 130*. Posso te mandar a chave do Pix?", [CAMINHOS, dela("Viver em paz")], LINKS)).toBeNull();
    expect(chaveSemSim(COBRA, [nossa("12345678000199"), dela("obrigada")], LINKS)).toBeNull();
  });
});
