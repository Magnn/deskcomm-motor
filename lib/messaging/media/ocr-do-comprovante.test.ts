import { describe, expect, it } from "vitest";

import { conferirComprovante } from "@/lib/pagamentos/comprovante-pix";
import { ocrDoPdf, textoDoComprovantePorOcr } from "./ocr-do-comprovante";

// Texto como o Tesseract devolve de um comprovante do Nubank (30/11/2026, Cris: R$ 130).
const OCR = `Comprovante de transferência
30 NOV 2026 - 11:29:12
Valor R$ 130,00
Tipo de transferência Pix
Destino
Nome MATHEUS LOBATO BOCALON
Chave +5569993677810
Instituição PICPAY
ID da transação: E18236120202611301428s11130f349c`;

describe("textoDoComprovantePorOcr", () => {
  it("⭐ comprovante com ID e um valor vira texto que a conferência aceita", () => {
    const t = textoDoComprovantePorOcr(OCR)!;
    expect(t).toContain("E18236120202611301428s11130f349c");
    const r = conferirComprovante({
      texto: t,
      chave: { holder: "Matheus Lobato Bocalon", key: "+5569993677810" } as never,
      cobrancas: [{ valorCents: 13000, quantidade: 1, nome: null, enviadaEm: new Date("2026-11-28T15:21:03Z") }],
      extras: [],
      valoresDoPrincipal: [13000],
      agora: new Date("2026-11-30T14:35:00Z"),
    });
    expect(r).toMatchObject({ tipo: "confere_principal", valorCents: 13000 });
  });

  it("⭐ ID quebrado pela linha da tela é juntado (OCR real de 30/11)", () => {
    const nubank = "Comprovante de transferência 30 NOV 2026 - 09:17:31 Valor R$ 27,00 Destino Nome . MATHEUSLOBATO BOCALON Chave Pix +5569993677810 1D da transação: E1823612020261130 1217s007c9cae53 Estamo";
    expect(textoDoComprovantePorOcr(nubank)).toContain("E1823612020261130 1217s007c9cae53");
    const c6 = "Matheus Lobato Bocalon Banco: 380 - PICPAY 1D da transação E31872495202611301231 FwicdgWwUyl Chave +5569993677810 Valor R$ 130,00 Data e hora da transação segunda-feira, 30 de novembro de 2026, 09:32";
    expect(textoDoComprovantePorOcr(c6)).not.toBeNull();
  });

  it("sem ID do Pix, com dois valores ou sem texto: fica para a visão", () => {
    expect(textoDoComprovantePorOcr("foto de um gato R$ 130,00")).toBeNull();
    expect(textoDoComprovantePorOcr(`${OCR}\nTarifa R$ 2,50`)).toBeNull();
    expect(textoDoComprovantePorOcr(null)).toBeNull();
    expect(textoDoComprovantePorOcr("")).toBeNull();
  });
});

describe("ocrDoPdf", () => {
  it("arquivo que não é PDF (ou sem o poppler instalado) devolve null, nunca lança — a visão segue", async () => {
    expect(await ocrDoPdf(Buffer.from("não sou um pdf"))).toBeNull();
  });
});
