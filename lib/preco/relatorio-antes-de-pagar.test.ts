import { describe, expect, it } from "vitest";

import { baloesPelaChave } from "@/lib/pagamentos/como-pagar-pix";

import { adiantaRelatorio, blocoDoRelatorioAguardando, relatoriosAguardandoPagamento } from "./relatorio-antes-de-pagar";
import type { Extra } from "./tipos";

const SINASTRIA = { name: "Sinastria Amorosa", price_cents: 6700, report: { kind: "sinastria", title: "O Código da Conexão" } } as unknown as Extra;
const PERGUNTA = { name: "Pergunta nova", price_cents: 2700 } as unknown as Extra;
const agora = new Date("2026-12-18T20:20:00Z");
const cobrou = { direction: "outbound", body: baloesPelaChave("R$ 67 (Sinastria Amorosa)", "62917956000100", "Arcanum Imperium Digital")[0]!, sent_at: "2026-12-18T20:10:00Z" };

describe("relatório em PDF só depois de pago", () => {
  it("⭐ 18/12: Sinastria cobrada e não paga fica aguardando; paga, sai da lista", () => {
    expect(relatoriosAguardandoPagamento([SINASTRIA, PERGUNTA], [cobrou], [], agora).map((e) => e.name)).toEqual(["Sinastria Amorosa"]);
    expect(relatoriosAguardandoPagamento([SINASTRIA], [cobrou], [{ slug: "sinastria-amorosa" } as never], agora)).toEqual([]);
    expect(relatoriosAguardandoPagamento([SINASTRIA], [], [], agora)).toEqual([]);
  });

  it("⭐ a leitura adiantada no chat é recusada (o caso do Paulinho)", () => {
    const pend = relatoriosAguardandoPagamento([SINASTRIA], [cobrou], [], agora);
    expect(adiantaRelatorio("*1) Por que ela mexe tanto com você*\nVocê é de Capricórnio, ela de Escorpião.", pend)).toMatch(/Envio recusado/);
    expect(adiantaRelatorio("Você é de Aquário e a Juliana de Escorpião: ar e água.", pend)).toMatch(/PDF/);
  });

  it("o resto da conversa passa: pedir os dados, acolher, falar do que o relatório vai mostrar", () => {
    const pend = relatoriosAguardandoPagamento([SINASTRIA], [cobrou], [], agora);
    expect(adiantaRelatorio("Recebi o seu comprovante. Me manda o nome e a data de nascimento de vocês dois?", pend)).toBeNull();
    expect(adiantaRelatorio("*1) qualquer coisa*", [])).toBeNull();
    expect(blocoDoRelatorioAguardando(pend)).toMatch(/NÃO adiante/);
    expect(blocoDoRelatorioAguardando([])).toBe("");
  });
});
