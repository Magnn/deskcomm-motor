import { describe, expect, it } from "vitest";

import { baloesPelaChave } from "@/lib/pagamentos/como-pagar-pix";
import type { Extra } from "@/lib/preco/tipos";

import { passoDaLeitura } from "./estado-da-leitura";
import { blocoDaLeituraPagaSemRegistro, leituraPagaSemRegistro, recusaDaCartaSemRegistro } from "./leitura-paga-sem-registro";

const COMPLETA = { name: "Leitura Completa", price_cents: 5000, when: "x", opens_reading: true, reading_cards: 5 } as Extra;
const VELA = { name: "Vela", price_cents: 5000, when: "x" } as Extra;
const EXTRAS = [COMPLETA, VELA];
const sai = (body: string, sent_at: string) => ({ direction: "outbound" as const, body, sent_at });
const chega = (body: string, sent_at: string) => ({ direction: "inbound" as const, body, sent_at });
const cobra = (nome: string) => sai(baloesPelaChave(`R$ 50 (${nome})`, "62917956000100", "Arcanum Imperium Digital")[0]!, "2026-12-26T15:10:03Z");
const PEDE_E_ESCOLHE = [
  sai("Me adianta os seus 5 números de 1 a 22, um por um, que eu já abro a mesa.", "2026-12-26T15:19:51Z"),
  chega("8 16 11 21 12", "2026-12-26T15:20:53Z"),
];
const GRATIS_NO_MEIO = [
  sai("Escolhe 3 números, de 1 a 22.", "2026-12-26T15:00:00Z"),
  chega("3 9 14", "2026-12-26T15:01:00Z"),
  sai("CARTA 1: O Mago\nVocê tem as ferramentas.", "2026-12-26T15:02:00Z"),
];

describe("leitura paga com o comprovante em dúvida (26/12/2026)", () => {
  it("controle do defeito: sem registro, os 5 números viravam a leitura grátis de 3 cartas", () => {
    expect(passoDaLeitura("org:lead", [cobra("Leitura Completa"), ...PEDE_E_ESCOLHE])?.cartas).toHaveLength(3);
  });
  it("⭐ a mesa espera, e a carta é recusada", () => {
    const presa = leituraPagaSemRegistro([cobra("Leitura Completa"), ...PEDE_E_ESCOLHE], EXTRAS, true);
    expect(presa?.name).toBe("Leitura Completa");
    expect(recusaDaCartaSemRegistro("Vou abrir com os seus números.\n\nCARTA 1: *A Torre* (carta número 8 da mesa).", presa)).toContain("NÃO revele");
    expect(recusaDaCartaSemRegistro("Os seus números estão guardados comigo.", presa)).toBeNull();
    expect(blocoDaLeituraPagaSemRegistro(presa!)).toContain("5 cartas");
  });
  it("comprovante sem dúvida, outro produto ou nenhuma cobrança: nada muda", () => {
    expect(leituraPagaSemRegistro([cobra("Leitura Completa"), ...PEDE_E_ESCOLHE], EXTRAS, false)).toBeNull();
    expect(leituraPagaSemRegistro([cobra("Vela"), ...PEDE_E_ESCOLHE], EXTRAS, true)).toBeNull();
    expect(leituraPagaSemRegistro(PEDE_E_ESCOLHE, EXTRAS, true)).toBeNull();
    expect(recusaDaCartaSemRegistro("CARTA 1: O Mago", null)).toBeNull();
  });
  it("a leitura grátis que já estava no meio continua", () => {
    expect(leituraPagaSemRegistro([...GRATIS_NO_MEIO, cobra("Leitura Completa")], EXTRAS, true)).toBeNull();
  });
});
