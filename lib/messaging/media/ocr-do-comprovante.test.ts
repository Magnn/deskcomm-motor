import { describe, expect, it } from "vitest";

import { conferirComprovante } from "@/lib/pagamentos/comprovante-pix";
import { ocrDoPdf, textoDeReservaDoOcr, textoDoComprovantePorOcr } from "./ocr-do-comprovante";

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

// Texto real do Tesseract em 23/12/2026 (nomes trocados): a visão estava sem cota e estas leituras foram descartadas.
const PAGBANK =
  "Comprovante de envio de Pix 23/12/2026 às 16:05:06 Valor da transferência R$ 130,00 Tipo de transferência Pix Código da transação Pix EO8561701202612231904 8DAAB5SAAOSR Forma de pagamento Saldo da conta De FULANA DE TAL Para ARCANUM | D LTDA CNPJ 62.917.956/0001-00";
const CAIXA =
  "Pix Enviado R$ 130,00 Efetivada Recebedor: ARCANUMIDLÍTDA 23/12/2026às 18:02:20 EO0036030520267122321011a0aaa0a000 BPPIPS.A. 62.917.956/0001-00";

describe("textoDeReservaDoOcr", () => {
  it.each([
    ["PagBank", PAGBANK, "2026-12-23T19:05:00.000Z"],
    ["Caixa", CAIXA, "2026-12-23T21:02:00.000Z"],
  ])("⭐ %s com o ID mal lido: a conferência aceita pela data, hora e valor cobrado", (_banco, ocr, pagoEm) => {
    expect(textoDoComprovantePorOcr(ocr)).toBeNull();
    const r = conferirComprovante({
      texto: textoDeReservaDoOcr(ocr)!,
      chave: { holder: "Arcanum Imperium Digital", key: "62917956000100" } as never,
      cobrancas: [{ valorCents: 13000, quantidade: 1, nome: null, enviadaEm: new Date("2026-12-23T18:50:00Z") }],
      extras: [],
      valoresDoPrincipal: [13000],
      agora: new Date("2026-12-23T21:10:00Z"),
    });
    expect(r).toMatchObject({ tipo: "confere_principal", valorCents: 13000 });
    expect((r as { pagoEm: Date }).pagoEm.toISOString()).toBe(pagoEm);
  });

  it("sem data e hora, com dois valores ou foto comum: não serve de reserva", () => {
    expect(textoDeReservaDoOcr("Pix enviado R$ 130,00")).toBeNull();
    expect(textoDeReservaDoOcr(`${PAGBANK} Tarifa R$ 2,50`)).toBeNull();
    expect(textoDeReservaDoOcr("cardápio 23/12/2026 às 16:05 R$ 130,00")).toBeNull();
    expect(textoDeReservaDoOcr(null)).toBeNull();
  });

  it("⭐ ID que quebra no primeiro dígito da data é juntado (Nubank, 23/12/2026)", () => {
    const nu = "Comprovante de transferência 23 DEZ 2026 - 18:34:56 Valor R$ 50,00 1D da transação: E182361202 02612232134s0000aa0000 Estamos aqui";
    expect(textoDoComprovantePorOcr(nu)).not.toBeNull();
  });
});
