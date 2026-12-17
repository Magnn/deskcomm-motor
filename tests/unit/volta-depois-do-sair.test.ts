import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EntradaDeMensagem } from "@/lib/channels/pos-entrada";
import { ehPedidoDeVolta } from "@/lib/opt-out/deteccao";

/**
 * QUEM SAIU E VOLTOU PEDINDO ATENDIMENTO, VOLTA (decisão do dono em 28/11/2026).
 *
 * Medido em 27/11/2026: três pessoas que tinham escrito "Sair" voltaram pedindo leitura e ficaram sem resposta,
 * bloqueadas para sempre. O bloqueio é da pessoa; quem o desfaz é ela, pedindo de novo.
 */

const audit = vi.fn(async () => {});
vi.mock("@/lib/audit", () => ({ audit: (...a: unknown[]) => audit(...(a as [])) }));
vi.mock("@/lib/leads/nascimento-do-lead", () => ({ garantirLeadDaConversa: vi.fn(async () => ({ criado: false })) }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/dev/kick-local-pipeline", () => ({
  acelerarPipelineDeEventos: vi.fn(async () => {}),
  acelerarFluxoDoContato: vi.fn(async () => {}),
  kickLocalPipeline: vi.fn(async () => {}),
}));

let contato: { is_blocked: boolean; blocked_reason: string | null; force_human: boolean } | null;
let passagem: { motivo_codigo: string } | null;
let updatesDoContato: Record<string, unknown>[];

/** Builder do PostgREST que aceita qualquer encadeamento; só contato, passagem e o update do contato importam. */
function consulta(tabela: string, payload?: Record<string, unknown>): unknown {
  const fim = async () => {
    if (payload && tabela === "contacts") updatesDoContato.push(payload);
    if (payload) return { data: null, error: null };
    if (tabela === "contacts") return { data: contato, error: null };
    if (tabela === "passagens_de_atendimento") return { data: passagem, error: null };
    return { data: null, count: 0, error: null };
  };
  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") return (ok: (v: unknown) => void, erro: (e: unknown) => void) => fim().then(ok, erro);
        if (prop === "maybeSingle" || prop === "single") return fim;
        return () => consulta(tabela, payload);
      },
    },
  );
}

const admin = {
  from: (tabela: string) => ({
    select: () => consulta(tabela),
    update: (p: Record<string, unknown>) => consulta(tabela, p),
    insert: () => consulta(tabela, {}),
    upsert: () => consulta(tabela, {}),
  }),
  rpc: async () => ({ data: null, error: null }),
} as never;

const ENTRADA: EntradaDeMensagem = {
  organizationId: "org-1",
  contactId: "contato-1",
  conversationId: "conversa-1",
  messageId: "msg-1",
  channelSessionId: "sessao-1",
  texto: "Quero minha primeira leitura grátis",
  nomeDoContato: "Cliente",
  requestId: "req-1",
  origem: "canal_de_teste",
};

async function rodar(texto: string) {
  const { aplicarEfeitosPosEntrada } = await import("@/lib/channels/pos-entrada");
  await aplicarEfeitosPosEntrada(admin, { ...ENTRADA, texto });
}

const desbloqueio = () => updatesDoContato.find((u) => u.is_blocked === false);

beforeEach(() => {
  contato = { is_blocked: true, blocked_reason: "stop_keyword", force_human: true };
  passagem = { motivo_codigo: "suspected_optout" };
  updatesDoContato = [];
  audit.mockClear();
});

describe("ehPedidoDeVolta", () => {
  it.each(["Quero minha primeira leitura grátis", "Olá! Quero fazer minha leitura de tarot", "Quero minha leitura de cartas", "queria marcar uma consulta"])(
    "'%s' é pedido",
    (t) => expect(ehPedidoDeVolta(t)).toBe(true),
  );
  it.each(["Ok", "oi boa noite", "Obrigada", "Sair", "não quero mais receber", "Não quero"])("'%s' não é", (t) =>
    expect(ehPedidoDeVolta(t)).toBe(false),
  );
  it("o clique de anúncio/página conta como pedido", () => {
    expect(ehPedidoDeVolta("Olá! [ref:UDQJ47]", true)).toBe(true);
  });
});

describe("a volta na entrada da mensagem", () => {
  it("quem saiu pelo 'Sair' e pede leitura é desbloqueado e sai do humano da saída, com auditoria", async () => {
    await rodar("Quero minha primeira leitura grátis");
    expect(desbloqueio()).toEqual({ is_blocked: false, blocked_reason: null, blocked_at: null, force_human: false });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "contact.unblocked" }));
  });

  it("'ok' não desbloqueia", async () => {
    await rodar("Ok");
    expect(desbloqueio()).toBeUndefined();
  });

  it("bloqueio posto pela equipe fica", async () => {
    contato = { is_blocked: true, blocked_reason: "manual", force_human: false };
    await rodar("Quero minha leitura");
    expect(desbloqueio()).toBeUndefined();
  });

  it("quem foi para o humano por outro motivo continua com o humano (só o bloqueio sai)", async () => {
    passagem = { motivo_codigo: "risco_de_vida" };
    await rodar("Quero minha leitura");
    expect(desbloqueio()).toEqual({ is_blocked: false, blocked_reason: null, blocked_at: null });
  });

  it("⭐ 16/12: quem disse 'Parar atendimento' (só humano, sem bloqueio) e voltou pedindo a leitura, volta para a IA", async () => {
    contato = { is_blocked: false, blocked_reason: null, force_human: true };
    passagem = { motivo_codigo: "suspected_optout" };
    await rodar("Quero minha primeira leitura grátis");
    expect(updatesDoContato).toContainEqual({ force_human: false });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "contact.unblocked", metadata: expect.objectContaining({ estava_bloqueado: false }) }));
  });

  it("só humano por pedido de atendente ou sem passagem conhecida continua com o humano", async () => {
    contato = { is_blocked: false, blocked_reason: null, force_human: true };
    passagem = { motivo_codigo: "requested_human" };
    await rodar("Quero minha leitura");
    expect(updatesDoContato).toEqual([]);
    passagem = null;
    await rodar("Quero minha leitura");
    expect(updatesDoContato).toEqual([]);
  });

  it("sem pedido de volta ('oi'), nada muda", async () => {
    contato = { is_blocked: false, blocked_reason: null, force_human: true };
    await rodar("oi boa noite");
    expect(updatesDoContato).toEqual([]);
  });
});

