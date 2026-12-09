import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { blocoDaPausaDaVenda } from "@/lib/agent-engine/agent/conversa-gratuita";
import { SEM_DINHEIRO_PADRAO } from "@/lib/oferta-proativa/config";

import { blocoDePreco } from "./bloco-do-prompt";
import { entradaImediata } from "./estado-da-negociacao";
import { PAUSA_NA_CONVERSA_HORAS, reclamouDoValor } from "./pausa-da-oferta";

// Os três atendimentos de 28/11/2026 em que a agente atropelou a venda.
const escada = { list_price_cents: 13000, steps: [{ price_cents: 10000 }, { price_cents: 6000 }, { price_cents: 5000 }], min_down_payment_cents: 1000 };

describe("2x só quando é pagamento", () => {
  const relato =
    "No começo, ele vinha na minha casa duas vezes na semana e respondia. Agora vem só uma vez. Ele quer terminar, o que ele quer fazer da vida?";
  const conversa = (fala: string) => [
    { direction: "outbound", body: "O trabalho é R$ 130." },
    { direction: "inbound", body: fala },
  ];
  it("'duas vezes na semana' + 'fazer da vida' não é pedido de metade", () =>
    expect(entradaImediata(escada as never, conversa(relato) as never)).toBeNull());
  it("'faz em 2x?' e 'posso pagar em duas vezes' seguem virando a metade", () => {
    expect(entradaImediata(escada as never, conversa("faz em 2x?") as never)?.entradaCents).toBe(6500);
    expect(entradaImediata(escada as never, conversa("posso pagar em duas vezes?") as never)?.entradaCents).toBe(6500);
  });
});

describe("sem dinheiro", () => {
  const re = new RegExp(SEM_DINHEIRO_PADRAO, "i");
  it("reconhece o jeito de quem vive apertado", () => {
    expect(re.test("Mas não tenho sou camelo de rua vendo pano de prato está fraco a rua")).toBe(true);
    expect(re.test("Eu não tenho dinheiro")).toBe(true);
    expect(re.test("no final do mês ainda pior")).toBe(true);
  });
  it("não confunde com quem só não tem uma coisa", () => {
    expect(re.test("não tenho filhos com ele")).toBe(false);
    expect(re.test("Moro sozinha")).toBe(false);
  });
  it("depois do não, a oferta recusada sai da mesa e OUTRA já pode vir, com desejo antes (01/12/2026)", () => {
    expect(PAUSA_NA_CONVERSA_HORAS).toBe(24);
    const b = blocoDaPausaDaVenda(true, ["Pergunta nova", "Sinastria Amorosa"]);
    expect(b).toContain("SAI DA MESA");
    expect(b).toContain("ofereça OUTRA coisa, uma só");
    expect(b).toContain("Pergunta nova, Sinastria Amorosa");
    expect(b).not.toContain("NÃO ofereça nada");
    expect(blocoDaPausaDaVenda(false, ["Pergunta nova"])).toBe("");
  });
});

describe("desconto da régua só para quem reclamou do valor", () => {
  it("quem disse 'até mesmo se tiver custos' e calou não ganha desconto", () =>
    expect(reclamouDoValor("se puder fazer algo eu ficarei grato. Até mesmo se tiver custos.")).toBe(false));
  it("quem achou caro ou disse que não tem ganha", () => {
    expect(reclamouDoValor("achei caro / vou pensar")).toBe(true);
    expect(reclamouDoValor("tô sem dinheiro agora")).toBe(true);
  });
});

describe("combinado é silêncio", () => {
  it("pedir para começar antes da data vira entrada, sem valor sugerido (09/12/2026)", () => {
    const bloco = blocoDePreco({ ...(escada as object), enabled: true } as never, { reclamacoes: 0, combinadoCents: 6000 } as never);
    expect(bloco).toContain("O que cabe pra você hoje de entrada?");
    expect(bloco).not.toMatch(/entrada de R\$/);
  });
  it("a oferta proativa não chama quem tem retorno marcado", () => {
    const sql = readFileSync("lib/agent-engine/edge/crm/oferta-proativa.ts", "utf8");
    expect(sql).toMatch(/not exists \(select 1 from cron_jobs j[\s\S]{0,300}j\.next_run_at > now\(\)\)/);
  });
  it("o turno de fechar a data não traz oferta junto", () => {
    const turno = readFileSync("lib/agent-engine/agent/inbound-turn.ts", "utf8");
    expect(turno).toContain("ofertaDeHoje: null,");
  });
});
