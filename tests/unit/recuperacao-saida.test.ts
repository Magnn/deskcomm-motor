import { describe, expect, it } from "vitest";
import { motivoDoPasso, motivoDoPassoQuantoCabe, ofereceSaida } from "@/lib/recuperacao/decisao";

const MIN = 60_000;
const HORA = 60 * MIN;

describe("quando a retomada oferece a saída", () => {
  it("a 1ª chamada nunca: é onde a venda acontece", () => {
    expect(ofereceSaida(1, 3, 15 * MIN)).toBe(false);
    expect(ofereceSaida(1, 5, 9 * HORA)).toBe(false);
  });

  it("da 2ª em diante, com 1 h de silêncio", () => {
    expect(ofereceSaida(2, 3, 60 * MIN)).toBe(true);
    expect(ofereceSaida(3, 3, 21 * HORA)).toBe(true);
    expect(ofereceSaida(2, 3, 30 * MIN)).toBe(false);
  });

  it("a última, como antes, com 1 h de silêncio", () => {
    expect(ofereceSaida(2, 2, 60 * MIN)).toBe(true);
    expect(ofereceSaida(2, 2, 30 * MIN)).toBe(false);
  });

  it("a mensagem com oferta avisa dos botões sem tirar a oferta", () => {
    const m = motivoDoPasso(3, 5, 3 * HORA, 10000);
    expect(m).toContain("R$ 100");
    expect(m).toContain("Parar atendimento");
    expect(motivoDoPasso(1, 5, 15 * MIN, 10000)).not.toContain("Parar atendimento");
    expect(motivoDoPassoQuantoCabe(5, 5, 21 * HORA)).toContain("Parar atendimento");
  });
});
