import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { CartaoDoHabito } from "@/app/app/area-do-cliente/_habito";
import { diaNoFuso } from "@/lib/area-do-cliente/dados";
import { calcularHabito, itemDaCompra, type CompraDoHabito, type EventoDoHabito, type Habito } from "@/lib/area-do-cliente/habito";
import { IdiomaProvider } from "@/lib/i18n/IdiomaProvider";

const AGORA = new Date("2026-12-22T15:00:00Z");
const diaDe = (iso: string) => diaNoFuso(iso, "America/Sao_Paulo");
const ev = (contact_id: string, tipo: string, created_at: string): EventoDoHabito => ({ contact_id, tipo, created_at });
const compra = (contact_id: string, occurred_at: string, produto: string | null, extra: string | null = null): CompraDoHabito => ({
  contact_id,
  occurred_at,
  produto,
  extra,
});
const habito = (p: Partial<Parameters<typeof calcularHabito>[0]>) =>
  calcularHabito({ eventos: [], mensagens: [], compras: [], agora: AGORA, diaDe, ...p });

describe("o que foi comprado", () => {
  it("avulso vale pelo extra, inclusive com multiplicador no nome", () => {
    expect(itemDaCompra({ extra: "pergunta-nova", produto: "2× pergunta nova" })).toEqual({ tipo: "avulso", chave: "pergunta-nova" });
  });
  it("o restante de um trabalho não é compra nova", () => {
    expect(itemDaCompra({ extra: "restante", produto: "abertura do coração" })).toEqual({ tipo: "restante" });
  });
  it("trabalho vale pelo nome, sem os enfeites do registro", () => {
    expect(itemDaCompra({ extra: null, produto: "Trabalho espiritual: Abertura do Coração (ver o que liberar)" })).toEqual({
      tipo: "trabalho",
      chave: "abertura-do-coracao",
    });
  });
  it.each(["Pix pela chave (ver o que liberar)", "Trabalho espiritual", "", null])("%s não diz o que foi comprado", (produto) => {
    expect(itemDaCompra({ extra: null, produto })).toEqual({ tipo: "sem_nome" });
  });
});

describe("dias com visita e visitas sem ação", () => {
  it("conta o dia no relógio da empresa, não em UTC", () => {
    // 23h30 e 0h30 em São Paulo: o mesmo dia em UTC, dois dias para a empresa.
    const h = habito({ eventos: [ev("ana", "visitou", "2026-12-20T02:30:00Z"), ev("ana", "visitou", "2026-12-20T03:30:00Z")] });
    expect(h.diasComVisita.pessoas).toBe(1);
    expect(h.diasComVisita.faixas.find((f) => f.faixa === "2-3")?.pessoas).toBe(1);
    expect(h.visitasSemAcao).toEqual({ dias: 2, semAcao: 2 });
  });

  it("o que a tela registra sozinha não é ação; revelar a carta é", () => {
    const h = habito({
      eventos: [
        ev("ana", "visitou", "2026-12-21T12:00:00Z"),
        ev("ana", "servico_visto", "2026-12-21T12:01:00Z"),
        ev("ana", "app_oferecido", "2026-12-21T12:02:00Z"),
        ev("bia", "visitou", "2026-12-21T12:00:00Z"),
        ev("bia", "carta_do_dia", "2026-12-21T12:01:00Z"),
      ],
    });
    expect(h.visitasSemAcao).toEqual({ dias: 2, semAcao: 1 });
  });

  it("escrever no chat do app é visita com ação, mesmo sem a visita registrada", () => {
    const h = habito({ mensagens: [{ contact_id: "ana", created_at: "2026-12-21T12:00:00Z" }] });
    expect(h.diasComVisita.pessoas).toBe(1);
    expect(h.visitasSemAcao).toEqual({ dias: 1, semAcao: 0 });
  });

  it("confirmação de pagamento e convite não dizem que ela esteve na área", () => {
    const h = habito({ eventos: [ev("ana", "leitura_paga", "2026-12-21T12:00:00Z"), ev("bia", "convite_criado", "2026-12-21T12:00:00Z")] });
    expect(h.diasComVisita.pessoas).toBe(0);
    expect(h.visitasSemAcao).toEqual({ dias: 0, semAcao: 0 });
  });

  it("fica de fora o que passou dos 28 dias", () => {
    const h = habito({ eventos: [ev("ana", "visitou", "2026-11-20T12:00:00Z")] });
    expect(h.diasComVisita.pessoas).toBe(0);
  });

  it("15 dias diferentes caem na última faixa", () => {
    const eventos = Array.from({ length: 15 }, (_, i) => ev("ana", "visitou", `2026-12-${String(5 + i).padStart(2, "0")}T15:00:00Z`));
    expect(habito({ eventos }).diasComVisita.faixas.find((f) => f.faixa === "15+")?.pessoas).toBe(1);
  });
});

describe("recompra em 30 dias", () => {
  // A base: primeira compra entre 23/10 15h e 22/11 15h (60 a 30 dias antes de AGORA).
  const compras: CompraDoHabito[] = [
    // ana: trabalho e, dias depois, um avulso → recomprou.
    compra("ana", "2026-11-01T15:00:00Z", "abertura do coração"),
    compra("ana", "2026-11-05T15:00:00Z", "sinastria amorosa", "sinastria-amorosa"),
    // bia: o mesmo trabalho em três parcelas → não recomprou.
    compra("bia", "2026-11-01T15:00:00Z", "abertura do coração"),
    compra("bia", "2026-11-04T15:00:00Z", "abertura do coração"),
    compra("bia", "2026-11-06T15:00:00Z", "abertura do coração"),
    // carla: duas perguntas no mesmo dia são uma compra; outra pergunta dias depois é recompra.
    compra("carla", "2026-11-01T15:00:00Z", "pergunta nova", "pergunta-nova"),
    compra("carla", "2026-11-01T16:00:00Z", "pergunta nova", "pergunta-nova"),
    compra("carla", "2026-11-09T15:00:00Z", "pergunta nova", "pergunta-nova"),
    // dani: trabalho e, depois, um Pix sem nome → incerta.
    compra("dani", "2026-11-01T15:00:00Z", "abertura do coração"),
    compra("dani", "2026-11-03T15:00:00Z", "pix pela chave (ver o que liberar)"),
    // edu: entrada sem nome e, depois, um trabalho com nome → incerta (pode ser o restante).
    compra("edu", "2026-11-01T15:00:00Z", "pix pela chave (ver o que liberar)"),
    compra("edu", "2026-11-03T15:00:00Z", "abertura do coração"),
    // fabi: o restante marcado → não recomprou, nem incerta.
    compra("fabi", "2026-11-01T15:00:00Z", "abertura do coração"),
    compra("fabi", "2026-11-03T15:00:00Z", "restante do trabalho", "restante"),
    // gabi: outro trabalho, com outro nome → recomprou.
    compra("gabi", "2026-11-01T15:00:00Z", "abertura do coração"),
    compra("gabi", "2026-11-20T15:00:00Z", "oração dos sonhos"),
    // hana: o avulso veio depois dos 30 dias → não recomprou.
    compra("hana", "2026-11-01T15:00:00Z", "abertura do coração"),
    compra("hana", "2026-12-05T15:00:00Z", "sinastria amorosa", "sinastria-amorosa"),
    // ivo: comprou há menos de 30 dias → fora da base.
    compra("ivo", "2026-12-10T15:00:00Z", "abertura do coração"),
    compra("ivo", "2026-12-12T15:00:00Z", "pergunta nova", "pergunta-nova"),
  ];

  it("conta avulso e trabalho novo; parcela, restante e o que passou dos 30 dias não; sem nome fica incerto", () => {
    expect(habito({ compras }).recompra).toEqual({ base: 8, recompraram: 3, incertas: 2 });
  });
});

describe("o cartão do hábito", () => {
  const h: Habito = {
    diasComVisita: {
      pessoas: 7,
      faixas: [
        { faixa: "1", pessoas: 3 },
        { faixa: "2-3", pessoas: 2 },
        { faixa: "4-7", pessoas: 1 },
        { faixa: "8-14", pessoas: 1 },
        { faixa: "15+", pessoas: 0 },
      ],
    },
    visitasSemAcao: { dias: 20, semAcao: 5 },
    recompra: { base: 8, recompraram: 3, incertas: 2 },
  };
  const cartao = (locale: "pt-BR" | "es", habito: Habito = h) => render(createElement(IdiomaProvider, { locale, children: createElement(CartaoDoHabito, { habito }) }));

  it("mostra os três números em português", () => {
    cartao("pt-BR");
    expect(screen.getByText("Hábito (últimos 28 dias)")).toBeTruthy();
    expect(screen.getByText("7 pessoas estiveram na área.")).toBeTruthy();
    expect(screen.getByText("25%")).toBeTruthy();
    expect(screen.getByText("Em 5 de 20 dias com visita ela só olhou: não tocou em nada nem escreveu.")).toBeTruthy();
    expect(screen.getByText("38%")).toBeTruthy();
    expect(screen.getByText(/^3 de 8 pessoas que compraram entre 60 e 30 dias atrás/)).toBeTruthy();
    expect(screen.getByText(/^Outras 2 pagaram depois algo sem nome do produto/)).toBeTruthy();
  });

  it("em espanhol", () => {
    cartao("es");
    expect(screen.getByText("Hábito (últimos 28 días)")).toBeTruthy();
    expect(screen.getByText("En 5 de 20 días con visita solo miró: no tocó nada ni escribió.")).toBeTruthy();
    expect(screen.getByText(/^Otras 2 pagaron después/)).toBeTruthy();
  });

  it("sem base, mostra traço em vez de porcentagem", () => {
    cartao("pt-BR", { ...h, visitasSemAcao: { dias: 0, semAcao: 0 }, recompra: { base: 0, recompraram: 0, incertas: 0 } });
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(screen.queryByText(/^Outras /)).toBeNull();
  });
});
