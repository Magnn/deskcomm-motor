/**
 * O Pix do restante entra sozinho (pedido do dono, 09/12/2026). A Raimunda pagou a entrada de R$ 30 em 03/12 e mandou
 * mais R$ 30 em 09/12, sem cobrança na conversa: o comprovante ficou "em dúvida" na Central e a venda fora do faturamento.
 */
import { describe, expect, it, vi } from "vitest";

import type { ChavePixDaEmpresa } from "@/lib/preco/chave-pix";

import { comprovanteDoTurno, type DepsDoComprovante } from "./comprovante-no-turno";
import { conferirComprovante, type FalaDaConversa } from "./comprovante-pix";

const CHAVE: ChavePixDaEmpresa = { key: "+5569900001234", holder: "Fulano de Tal Silva", primary: true };
const AGORA = new Date("2026-12-09T20:06:00.000Z");
const ID = "E18236120202612091942s1368e86c12";
const comprovante = (valor: string, id = ID, nome = "FULANO DE TAL SILVA") =>
  `Comprovante de transferência Pix no valor de ${valor}. Data e hora: 09/12/2026 16:42. Recebedor: ${nome}. ID da transação: ${id}. Pagador: Andrea Santos`;
const conferir = (texto: string, restanteCents: number | null) =>
  conferirComprovante({ texto, chave: CHAVE, cobrancas: [], extras: [], valoresDoPrincipal: [13000, 10000, 6000, 5000], restanteCents, agora: AGORA });

describe("Pix do restante sem cobrança na conversa", () => {
  it("⭐ o caso da Raimunda: R$ 30 de um restante de R$ 100 entra como pagamento do restante", () => {
    expect(conferir(comprovante("R$ 30,00"), 10000)).toMatchObject({ tipo: "confere_restante", valorCents: 3000, idDoPix: ID });
    expect(conferir(comprovante("R$ 100,00"), 10000)).toMatchObject({ tipo: "confere_restante", valorCents: 10000 });
  });

  it("sem restante em aberto, continua sendo dúvida para a equipe", () => {
    expect(conferir(comprovante("R$ 30,00"), null)).toMatchObject({ tipo: "nao_confere", motivo: "não há cobrança pela chave nesta conversa" });
  });

  it("as provas continuam valendo: quem recebe, ID legível, Pix recente e até o que falta", () => {
    expect(conferir(comprovante("R$ 30,00", ID, "BELTRANO SOUZA"), 10000).tipo).toBe("nao_confere");
    expect(conferir(comprovante("R$ 30,00", "sem id"), 10000).tipo).toBe("nao_confere");
    expect(conferir(comprovante("R$ 30,00", "E18236120202611201942s1368e86c12"), 10000).tipo).toBe("nao_confere");
    expect(conferir(comprovante("R$ 130,00"), 10000)).toMatchObject({ tipo: "nao_confere", motivo: "o Pix passa do restante em aberto" });
  });

  it("no turno, registra como restante e só lê o restante quando chega comprovante sem cobrança", async () => {
    const registrar = vi.fn<DepsDoComprovante["registrar"]>(async () => ({ resultado: "registrado", negocio: "sem_negocio", entrega: "nao_pedida" }));
    const deps = { lerUso: vi.fn(async () => null), registrar } as DepsDoComprovante;
    const pricing = { enabled: true, list_price_cents: 13000, steps: [], pix_key: CHAVE } as never;
    const restante = vi.fn(async () => 10000);
    const imagem: FalaDaConversa = { direction: "inbound", type: "image", body: `[Mídia]\nConteúdo: ${comprovante("R$ 30,00")}`, sent_at: "2026-12-09T20:06:00.000Z" };
    const log = { info: vi.fn(), warn: vi.fn() };
    await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [imagem], restante, agora: AGORA, log });
    expect(registrar).toHaveBeenCalledWith("c1", expect.objectContaining({ valor_cents: 3000, extra: "restante", produto: "Restante do trabalho", iniciar_entrega: false }));
    const texto: FalaDaConversa = { direction: "inbound", type: "text", body: "oi", sent_at: "2026-12-09T20:06:00.000Z" };
    await comprovanteDoTurno(deps, { contactId: "c1", conversationId: "v", pricing, mensagens: [texto], restante, agora: AGORA, log });
    expect(restante).toHaveBeenCalledTimes(1);
  });
});
