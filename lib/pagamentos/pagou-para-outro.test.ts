import { describe, expect, it, vi } from "vitest";

import { comprovanteDoTurno } from "./comprovante-no-turno";
import { pagouParaOutro } from "./comprovante-pix";

const CNPJ = { key: "62917956000100", holder: "Arcanum Imperium Digital", primary: true as const };
const RESERVA = { key: "+5569900001234", holder: "Fulano de Tal Silva", primary: true as const };
// Leitura real de 25/12/2026, com o nome de quem pagou trocado.
const OUTRO =
  "O cliente enviou um comprovante de Pix. Texto lido da imagem: Comprovante de pagamento Pix 25/12/2026 - 00:34:26 Valor: R$ 47,00 Dados de quem recebeu Nome DLOCAL BRASIL INSTITUICAO DE PAGAMENTO CPF/CNPJ 25.021.356/0001-32 Solicitação ao pagador Whop Dados de quem pagou Nome BELTRANA";

describe("pagouParaOutro", () => {
  it("⭐ recebedor que não é nenhum dos meios da empresa", () => {
    expect(pagouParaOutro(OUTRO, [CNPJ, RESERVA])).toBe(true);
  });

  it.each([
    ["chave principal", "Comprovante de Pix R$ 27,00 Recebedor ARCANUM | D LTDA CNPJ 62.917.956/0001-00"],
    ["nome mal lido pelo OCR", "Comprovante de Pix R$ 27,00 Recebedor ARCANUMIDLÍTDA CNPJ 62.9l7.9S6"],
    ["chave reserva", "Comprovante de Pix R$ 27,00 Recebedor Fulano de Tal Silva"],
    ["Stripe no Pix", "Comprovante de Pix R$ 27,00 Recebedor Stripe Brasil Soluções de Pagamento"],
    ["CNPJ da Stripe no boleto", "Comprovante de boleto R$ 130,00 Beneficiário EMPRESA X CNPJ 22.121.209/0001-46"],
    ["Cakto", "Comprovante de Pix R$ 35,00 Recebedor CAKTO PAY LTDA"],
    ["sem recebedor na imagem", "Comprovante de Pix R$ 27,00 enviado às 10:00"],
    ["recebedor não informado", "Comprovante de Pix R$ 27,00 Recebedor: Não informado na imagem"],
    ["foto comum", "A imagem mostra o destino da viagem"],
  ])("%s não é outro recebedor", (_caso, texto) => {
    expect(pagouParaOutro(texto, [CNPJ, RESERVA])).toBe(false);
  });
});

describe("o turno com comprovante de outro recebedor", () => {
  it("⭐ não registra, avisa a equipe e não promete conferência", async () => {
    const registrar = vi.fn();
    const aoDuvidar = vi.fn();
    const bloco = await comprovanteDoTurno(
      { lerUso: vi.fn(async () => null), registrar },
      {
        contactId: "c1",
        conversationId: "v",
        pricing: { enabled: true, list_price_cents: 13000, steps: [], pix_key: CNPJ, extras: [], list_product_links: [] } as never,
        mensagens: [{ direction: "inbound", type: "image", body: `[Mídia]\nConteúdo: ${OUTRO}`, sent_at: "2026-12-25T03:34:00.000Z" }],
        aoDuvidar,
        agora: new Date("2026-12-25T03:36:00Z"),
        log: { info: vi.fn(), warn: vi.fn() },
      },
    );
    expect(registrar).not.toHaveBeenCalled();
    expect(aoDuvidar).toHaveBeenCalledWith(expect.stringContaining("outro recebedor"));
    expect(bloco).toContain("PAGAMENTO PARA OUTRO RECEBEDOR");
    expect(bloco).not.toContain("a equipe vai conferir");
  });
});
