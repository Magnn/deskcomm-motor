// A confirmação do Pix repete o valor e a hora lidos do comprovante (22/12/2026): a cliente sabe na hora que chegou o
// comprovante certo — o "mostra a prova de que recebeu o arquivo certo" do upload, levado à conversa.
import { describe, expect, it } from "vitest";

import type { ChavePixDaEmpresa } from "@/lib/preco/chave-pix";

import { blocoDaConferencia, quandoFoiPago } from "./comprovante-pix";

const CHAVE: ChavePixDaEmpresa = { key: "+5569900001234", holder: "Fulano de Tal Silva", primary: true };
// 22/12/2026 15:00 em Brasília (UTC−3).
const AGORA = new Date("2026-12-22T18:00:00Z");

describe("quando o Pix foi feito, como o banco imprime", () => {
  it("hoje, ontem e outro dia, na hora de Brasília", () => {
    expect(quandoFoiPago(new Date("2026-12-22T17:02:00Z"), AGORA)).toBe("de hoje, às 14:02");
    expect(quandoFoiPago(new Date("2026-12-21T12:15:00Z"), AGORA)).toBe("de ontem, às 09:15");
    expect(quandoFoiPago(new Date("2026-12-18T13:00:00Z"), AGORA)).toBe("de 18/12, às 10:00");
  });

  it("23h30 de Brasília é ontem, mesmo já sendo o dia seguinte em UTC", () => {
    expect(quandoFoiPago(new Date("2026-12-22T02:30:00Z"), AGORA)).toBe("de ontem, às 23:30");
  });
});

describe("o bloco da confirmação", () => {
  it("pagamento de produto: manda repetir valor e hora", () => {
    const b = blocoDaConferencia(
      { tipo: "confere_produto", produto: "Leitura do amor", valorCents: 13000, idDoPix: "E1", pagoEm: new Date("2026-12-22T17:02:00Z") },
      CHAVE,
      { produto: "Leitura do amor", entregaSozinha: false },
      AGORA,
    );
    expect(b).toContain("o Pix de R$ 130 de hoje, às 14:02");
  });

  it("valor solto também", () => {
    const b = blocoDaConferencia({ tipo: "confere_valor", valorCents: 3000, idDoPix: "E2", pagoEm: new Date("2026-12-21T12:15:00Z") }, CHAVE, undefined, AGORA);
    expect(b).toContain("R$ 30 de ontem, às 09:15");
  });

  it("comprovante em dúvida NÃO ganha a frase (o pagamento não está confirmado)", () => {
    expect(blocoDaConferencia({ tipo: "nao_confere", motivo: "data" }, CHAVE, undefined, AGORA)).not.toContain("Recebi seu Pix");
  });
});
