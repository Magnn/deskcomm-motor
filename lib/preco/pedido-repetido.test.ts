import { describe, expect, it } from "vitest";
import { pedidoRepetido } from "./pedido-repetido";

const AGORA = new Date("2026-11-28T15:24:00Z");
const cig = (body: string, min: number) => ({ direction: "outbound", body, sent_at: new Date(AGORA.getTime() - min * 60000).toISOString() });
const cli = (body: string, min: number, type = "text") => ({ direction: "inbound", body, type, sent_at: new Date(AGORA.getTime() - min * 60000).toISOString() });

describe("o mesmo pedido não sai em seguida (28/11)", () => {
  it("⭐ comprovante pedido há 2 minutos não é pedido de novo", () => {
    const h = [cig("Quando o pagamento entrar, me manda o comprovante aqui que eu confiro, tá bom?", 2), cli("Ok.", 1)];
    expect(pedidoRepetido("Quando o pagamento cair, me manda o comprovante do Pix de *R$ 130* aqui que eu confiro na hora.", h, [], AGORA)).not.toBeNull();
  });

  it("depois de 30 minutos, ou depois de chegar imagem, pode pedir", () => {
    expect(pedidoRepetido("Me manda o comprovante aqui?", [cig("Me manda o comprovante aqui que eu confiro.", 40)], [], AGORA)).toBeNull();
    const h = [cig("Me manda o comprovante aqui que eu confiro.", 5), cli("foto", 2, "image")];
    expect(pedidoRepetido("Me manda o comprovante certinho?", h, [], AGORA)).toBeNull();
  });

  it("o balão da cobrança com a chave passa sempre", () => {
    const h = [cig("Me manda o comprovante aqui que eu confiro.", 2)];
    expect(pedidoRepetido("Pra pagar no Pix (*R$ 130*): copie a chave. Assim que fizer, me manda o comprovante aqui.", h, [], AGORA)).toBeNull();
  });

  it("os 3 números saem uma vez por turno", () => {
    expect(pedidoRepetido("Vamos lá, meu bem: só me manda os 3 números de 1 a 22.", [], ["Me diz 3 números de 1 a 22 pra eu virar as cartas."], AGORA)).not.toBeNull();
    expect(pedidoRepetido("Me diz 3 números de 1 a 22.", [cig("Me diz 3 números de 1 a 22.", 3)], [], AGORA)).toBeNull();
  });
});
