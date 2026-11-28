/**
 * A recuperação de silêncio: cada passo vencido acorda o agente uma vez; quem combinou retorno não é
 * cobrado, só tem a conversa mantida aberta. A regra de QUEM não se toca mora na consulta, conferida no
 * schema real pelo invariante `recuperacao-de-silencio-no-banco`.
 */
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_CHANNEL_PROVIDER } from "@/lib/channels/capabilities";
import { RECUPERACAO_PADRAO as PADRAO_DO_PRODUTO } from "@/lib/recuperacao/config";

// A régua de três passos curtos é o cenário destes testes (silêncio de minutos); o padrão do produto é outro.
const RECUPERACAO_PADRAO = { ...PADRAO_DO_PRODUTO, steps_minutes: [3, 15, 180] };

import {
  CONSULTA_DE_SILENCIOSAS,
  FALAS_COM_VALOR,
  MAXIMO_DE_CHAMADAS_POR_RODADA,
  REGISTRO_DA_CHAMADA,
  decidirChamada,
  recuperarSilenciosos,
} from "./recuperacao-por-silencio";

const AGORA = new Date("2026-10-06T15:00:00Z");
const ha = (min: number) => new Date(AGORA.getTime() - min * 60_000).toISOString();
const daqui = (min: number) => new Date(AGORA.getTime() + min * 60_000).toISOString();
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never;

const ORG = "22222222-2222-4222-8222-222222222222";
const CONVERSA = "33333333-3333-4333-8333-333333333333";
const CONTATO = "44444444-4444-4444-8444-444444444444";

const silenciosa = (over: object = {}) => ({
  conversation_id: CONVERSA,
  organization_id: ORG,
  contact_id: CONTATO,
  provider: null as string | null,
  timezone: "America/Sao_Paulo",
  followup: { recovery: RECUPERACAO_PADRAO } as unknown,
  published_at: ha(24 * 60) as string | null,
  anchor_message_id: "11111111-1111-4111-8111-111111111111",
  last_inbound_at: ha(10),
  last_outbound_at: ha(4),
  feitas: 0,
  ultima_em: null as string | null,
  silence_since: null as string | null,
  janela_enviada: false,
  retorno_em: null as string | null,
  ...over,
});

const FRONTEIRA = {
  organization_id: ORG,
  contact_id: CONTATO,
  conversation_id: CONVERSA,
  service_revision: 1,
  demanda_id: null,
  demanda_revision: null,
  status: "open",
  demanda_fechada_em: null,
};

function poolCom(
  linhas: object[],
  opcoes: { registra?: boolean; fila?: "ok" | "falha"; falas?: Array<string | { body: string; created_at: string }> } = {},
) {
  const chamadas: Array<{ sql: string; params: unknown[] }> = [];
  return {
    chamadas,
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      chamadas.push({ sql, params });
      if (sql === CONSULTA_DE_SILENCIOSAS) return { rows: linhas };
      // Fala sem hora é de dois dias atrás: fora da conta de "um preço por dia".
      if (sql === FALAS_COM_VALOR)
        return { rows: (opcoes.falas ?? []).map((f) => (typeof f === "string" ? { body: f, created_at: ha(48 * 60) } : f)) };
      if (sql === REGISTRO_DA_CHAMADA) return { rows: opcoes.registra === false ? [] : [{ id: "registro-1" }] };
      if (sql.includes("insert into job_queue")) {
        if (opcoes.fila === "falha") throw new Error("fila fora");
        return { rows: [{ id: "job-1" }] };
      }
      if (sql.includes("from conversations c")) return { rows: [FRONTEIRA] };
      return { rows: [] };
    }),
  };
}

describe("a oferta do passo olha o que a conversa já disse", () => {
  const tresHoras = 181;
  const comOferta = silenciosa({
    followup: { recovery: { ...RECUPERACAO_PADRAO, steps_minutes: [3, 15, 180], step_offers_cents: [null, null, 10000] } },
    pricing: { steps: [{ price_cents: 10000 }, { price_cents: 6000 }] },
    ouviu_preco: true,
    falas_finais: "achei caro",
    feitas: 2,
    last_inbound_at: ha(tresHoras + 10),
    last_outbound_at: ha(tresHoras),
  });
  const motivoEnfileirado = (pool: ReturnType<typeof poolCom>) =>
    JSON.stringify(pool.chamadas.find((c) => c.sql.includes("insert into job_queue"))?.params);

  it("⭐ o caso de 31/10: quem ouviu R$ 60 recebe a retomada comum, não 'consegui deixar por R$ 100'", async () => {
    const pool = poolCom([comOferta], { falas: ["É R$ 60, uma vez só."] });
    const r = await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(r.chamadas).toBe(1);
    expect(motivoEnfileirado(pool)).not.toContain("R$ 100");
  });

  it("⭐ 28/11: quem ouviu o valor e calou SEM reclamar dele não recebe valor menor da régua", async () => {
    const pool = poolCom([{ ...comOferta, falas_finais: "se puder fazer algo eu ficarei grato. Até mesmo se tiver custos." }], {
      falas: ["Pra você fica R$ 130."],
    });
    await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(motivoEnfileirado(pool)).not.toContain("R$ 100");
  });

  it("quem só ouviu o valor cheio e reclamou dele recebe a oferta", async () => {
    const pool = poolCom([comOferta], { falas: ["Pra você fica R$ 130."] });
    await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(motivoEnfileirado(pool)).toContain("R$ 100");
  });

  it("⭐ um preço por dia (21/11): quem ouviu R$ 100 há 3 h não recebe R$ 60 da régua; depois de 24 h, recebe", async () => {
    const passoDe60 = silenciosa({
      followup: { recovery: { ...RECUPERACAO_PADRAO, steps_minutes: [3, 15, 180], step_offers_cents: [null, null, 6000] } },
      pricing: { steps: [{ price_cents: 10000 }, { price_cents: 6000 }] },
      ouviu_preco: true,
      falas_finais: "tá caro pra mim",
      feitas: 2,
      last_inbound_at: ha(tresHoras + 10),
      last_outbound_at: ha(tresHoras),
    });
    const hoje = poolCom([passoDe60], { falas: [{ body: "Consegui deixar por R$ 100 pra você.", created_at: ha(180) }] });
    await recuperarSilenciosos(hoje as never, log, { agora: AGORA });
    expect(motivoEnfileirado(hoje)).not.toContain("R$ 60");

    const ontem = poolCom([passoDe60], { falas: [{ body: "Consegui deixar por R$ 100 pra você.", created_at: ha(25 * 60) }] });
    await recuperarSilenciosos(ontem as never, log, { agora: AGORA });
    expect(motivoEnfileirado(ontem)).toContain("R$ 60");
  });

  it("passo sem oferta não gasta a consulta das falas", async () => {
    const pool = poolCom([silenciosa()]);
    await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(pool.chamadas.some((c) => c.sql === FALAS_COM_VALOR)).toBe(false);
  });
});

describe("decidirChamada", () => {
  it("régua padrão: 4 min de silêncio dispara a 1ª; com a 1ª feita, só aos 15 min sai a 2ª", () => {
    expect(decidirChamada(silenciosa(), AGORA, true)).toMatchObject({ kind: "step", step: 1 });
    expect(decidirChamada(silenciosa({ last_outbound_at: ha(2) }), AGORA, true)).toBeNull();
    // A fala do agente mais recente é a própria 1ª chamada: o relógio vem de `silence_since`, não dela.
    const depoisDaPrimeira = { feitas: 1, ultima_em: ha(9), last_outbound_at: ha(9), silence_since: ha(12) };
    expect(decidirChamada(silenciosa(depoisDaPrimeira), AGORA, true)).toBeNull();
    const aos15 = { feitas: 1, ultima_em: ha(13), last_outbound_at: ha(13), silence_since: ha(16), last_inbound_at: ha(20) };
    expect(decidirChamada(silenciosa(aos15), AGORA, true)).toMatchObject({ kind: "step", step: 2 });
  });

  it("recuperação desligada ou ausente no agente: ninguém é chamado", () => {
    expect(decidirChamada(silenciosa({ followup: { enabled: true } }), AGORA, true)).toBeNull();
    const desligada = { recovery: { ...RECUPERACAO_PADRAO, enabled: false } };
    expect(decidirChamada(silenciosa({ followup: desligada }), AGORA, true)).toBeNull();
  });

  it("⭐ a consulta mede desde quando a recuperação está LIGADA — republicar o roteiro não reinicia a data", () => {
    // Medido em produção em 10/10/2026: a data era a da última publicação do agente, e cada
    // republicação (três num dia) tirava da régua toda conversa que já estava em silêncio —
    // 505 de 581 candidatas barradas, 190 pessoas com o link na mão sem nenhuma retomada.
    expect(CONSULTA_DE_SILENCIOSAS).toContain("coalesce(lig.ligada_em, ag.published_at) as published_at");
    expect(CONSULTA_DE_SILENCIOSAS).toContain("select min(x.published_at) as ligada_em");
    // A sequência é a das versões com a recuperação ligada DEPOIS da última sem ela.
    expect(CONSULTA_DE_SILENCIOSAS).toContain("coalesce(y.followup->'recovery'->>'enabled', 'false') <> 'true'");
  });

  it("⭐ régua que não começou a tempo não começa atrasada; a que já começou segue", () => {
    // Último passo aos 180 min + 60 de folga: calado há 5 h sem nenhuma chamada não recebe a "primeira".
    expect(decidirChamada(silenciosa({ last_outbound_at: ha(300), last_inbound_at: ha(310) }), AGORA, true)).toBeNull();
    // Dentro da folga ainda começa.
    expect(decidirChamada(silenciosa({ last_outbound_at: ha(200), last_inbound_at: ha(210) }), AGORA, true)).toMatchObject({ kind: "step", step: 1 });
    // Já iniciada: o 3º passo sai mesmo com o silêncio longo.
    const emCurso = { feitas: 2, ultima_em: ha(200), silence_since: ha(300), last_outbound_at: ha(200), last_inbound_at: ha(310) };
    expect(decidirChamada(silenciosa(emCurso), AGORA, true)).toMatchObject({ kind: "step", step: 3 });
  });

  it("⭐ o caso medido: passo acrescentado à régua não dispara para quem já passou muito da hora dele", () => {
    // Três passos feitos, calada há 15 h, e a régua ganhou um quarto passo aos 360 min: ele venceu há 9 h.
    const quatro = { recovery: { enabled: true, steps_minutes: [3, 15, 180, 360], keep_window: { enabled: false, hours_before_close: 3 } } };
    const fria = { followup: quatro, feitas: 3, ultima_em: ha(720), silence_since: ha(900), last_outbound_at: ha(720), last_inbound_at: ha(910) };
    expect(decidirChamada(silenciosa(fria), AGORA, true)).toBeNull();
    // Na hora dele (calada há 6 h 10 min), o quarto passo sai.
    const naHora = { followup: quatro, feitas: 3, ultima_em: ha(190), silence_since: ha(370), last_outbound_at: ha(190), last_inbound_at: ha(380) };
    expect(decidirChamada(silenciosa(naHora), AGORA, true)).toMatchObject({ kind: "step", step: 4 });
  });

  it("⭐ quem está num fluxo não é chamado pela agente — nem parado numa pergunta do funil (fluxo isolado, 20/10/2026)", () => {
    const filtro = CONSULTA_DE_SILENCIOSAS.slice(CONSULTA_DE_SILENCIOSAS.indexOf("where v.status"));
    expect(filtro).toContain("e.status in ('active', 'waiting_reply', 'paused_handoff')");
    expect(CONSULTA_DE_SILENCIOSAS).not.toContain("parada_em_pergunta");
  });

  it("silêncio que começou antes de a recuperação ser ligada não inicia a régua; régua já iniciada continua", () => {
    const publicadoAgora = { published_at: ha(1), last_outbound_at: ha(4) };
    expect(decidirChamada(silenciosa(publicadoAgora), AGORA, true)).toBeNull();
    const jaIniciada = { published_at: ha(1), feitas: 1, ultima_em: ha(13), last_outbound_at: ha(13), silence_since: ha(16), last_inbound_at: ha(20) };
    expect(decidirChamada(silenciosa(jaIniciada), AGORA, true)).toMatchObject({ kind: "step", step: 2 });
  });

  it("⭐ quem recusou por último não é chamado; recusa que ficou para trás não segura a régua (29/10/2026)", () => {
    const recusou = silenciosa({ falas_finais: "oi / eu estou lhe dizendo que não tenho mais interesse a fazer o trabalho" });
    expect(decidirChamada(recusou, AGORA, true)).toBeNull();
    const voltou = silenciosa({ falas_finais: "não tenho mais interesse / na verdade quero sim, me manda o Pix" });
    expect(decidirChamada(voltou, AGORA, true)).toMatchObject({ kind: "step", step: 1 });
  });

  it("quem combinou retorno não é cobrado pela régua", () => {
    const comRetorno = silenciosa({ retorno_em: daqui(60), last_outbound_at: ha(30), last_inbound_at: ha(40) });
    expect(decidirChamada(comRetorno, AGORA, true)).toBeNull();
  });

  it("retorno combinado para depois do prazo de 24 h: nas últimas 3 h sai a mensagem de manter aberta, uma vez", () => {
    const base = { retorno_em: daqui(3 * 24 * 60), last_outbound_at: ha(21 * 60) };
    expect(decidirChamada(silenciosa({ ...base, last_inbound_at: ha(20 * 60) }), AGORA, true)).toBeNull();
    const nasUltimasHoras = silenciosa({ ...base, last_inbound_at: ha(22 * 60) });
    expect(decidirChamada(nasUltimasHoras, AGORA, true)).toMatchObject({ kind: "keep_window", step: 0 });
    expect(decidirChamada({ ...nasUltimasHoras, janela_enviada: true }, AGORA, true)).toBeNull();
  });

  it("canal sem prazo de 24 h não tem o que manter aberto", () => {
    const semPrazo = silenciosa({
      retorno_em: daqui(3 * 24 * 60),
      last_inbound_at: ha(22 * 60),
      last_outbound_at: ha(21 * 60),
    });
    expect(decidirChamada(semPrazo, AGORA, false)).toBeNull();
  });

  it("fora da faixa de horário do follow-up a régua espera", () => {
    // 15:00Z = 12:00 em São Paulo; faixa só de manhã cedo.
    const followup = { recovery: RECUPERACAO_PADRAO, send_window: { start: "06:00", end: "08:00", weekdays: [0, 1, 2, 3, 4, 5, 6] } };
    expect(decidirChamada(silenciosa({ followup }), AGORA, true)).toBeNull();
  });
});

describe("recuperarSilenciosos", () => {
  it("⭐ número por QR numa organização que exige a janela: manda a mensagem de manter aberta antes de fechar", async () => {
    const qr = { provider: DEFAULT_CHANNEL_PROVIDER, retorno_em: daqui(3 * 24 * 60), last_inbound_at: ha(22 * 60), last_outbound_at: ha(21 * 60) };
    const exige = await recuperarSilenciosos(poolCom([silenciosa({ ...qr, so_dentro_da_janela: true })]) as never, log, { agora: AGORA });
    expect(exige.janelas, "sem isto o retorno combinado cai fora da janela e é recusado na saída").toBe(1);
    // CONTROLE: sem a exigência, o QR fala livre a qualquer hora e não precisa manter nada aberto.
    const livre = await recuperarSilenciosos(poolCom([silenciosa(qr)]) as never, log, { agora: AGORA });
    expect(livre.janelas).toBe(0);
  });

  it("⭐ fila represada sai aos poucos: no máximo o teto por rodada, do silêncio mais recente para o mais antigo", async () => {
    const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    // 60 conversas com a 1ª chamada vencida; a de índice 0 é a que se calou há MENOS tempo.
    const muitas = Array.from({ length: 60 }, (_, i) =>
      silenciosa({ conversation_id: id(i), anchor_message_id: id(1000 + i), last_outbound_at: ha(4 + i), last_inbound_at: ha(10 + i) }),
    );
    // A consulta devolve da mais antiga para a mais nova — a ordem que deixava as novas de fora.
    const pool = poolCom([...muitas].reverse());
    const r = await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(r.chamadas).toBe(MAXIMO_DE_CHAMADAS_POR_RODADA);
    const registradas = pool.chamadas.filter((c) => c.sql === REGISTRO_DA_CHAMADA).map((c) => c.params[1]);
    expect(registradas[0]).toBe(id(0));
    expect(registradas).not.toContain(id(59));
  });

  it("passo vencido: registra a chamada na âncora e enfileira UM turno de retorno com o motivo e a fronteira", async () => {
    const pool = poolCom([silenciosa()]);
    const r = await recuperarSilenciosos(pool as never, log, { agora: AGORA });

    expect(r).toEqual({ chamadas: 1, janelas: 0 });
    const registro = pool.chamadas.find((c) => c.sql === REGISTRO_DA_CHAMADA);
    expect(registro?.params.slice(0, 6)).toEqual([ORG, CONVERSA, CONTATO, "11111111-1111-4111-8111-111111111111", "step", 1]);
    const jobs = pool.chamadas.filter((c) => c.sql.includes("insert into job_queue"));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.params[1]).toBe(CONTATO);
    expect(jobs[0]?.params[2]).toBe("followup_turn");
    const payload = jobs[0]?.params[4] as { reason: string; service_boundary: object; recovery: object };
    expect(payload.reason).toContain("chamada 1 de 3");
    expect(payload.service_boundary).toMatchObject({ conversation_id: CONVERSA, service_revision: 1 });
    expect(payload.recovery).toEqual({ kind: "step", step: 1 });
  });

  it("outro worker registrou o passo primeiro: nada é enfileirado", async () => {
    const pool = poolCom([silenciosa()], { registra: false });
    const r = await recuperarSilenciosos(pool as never, log, { agora: AGORA });

    expect(r).toEqual({ chamadas: 0, janelas: 0 });
    expect(pool.chamadas.some((c) => c.sql.includes("insert into job_queue"))).toBe(false);
  });

  it("a fila recusou: o registro é desfeito, para o passo poder ser tentado de novo", async () => {
    const pool = poolCom([silenciosa()], { fila: "falha" });
    await expect(recuperarSilenciosos(pool as never, log, { agora: AGORA })).rejects.toThrow("fila fora");
    const desfeito = pool.chamadas.find((c) => c.sql.startsWith("delete from silence_recovery_attempts"));
    expect(desfeito?.params).toEqual(["registro-1"]);
  });

  it("nada vencido: nenhuma escrita", async () => {
    const pool = poolCom([silenciosa({ last_outbound_at: ha(1) })]);
    const r = await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(r).toEqual({ chamadas: 0, janelas: 0 });
    expect(pool.chamadas).toHaveLength(1);
  });
});

describe("a régua respeita a oferta pequena de pé", () => {
  const pergunta = { name: "Pergunta nova", when: "x", delivery: "x", price_cents: 700 };
  const candidata = (feitas: number, minutos: number, recovery: object) =>
    silenciosa({
      followup: { recovery: { ...RECUPERACAO_PADRAO, steps_minutes: [3, 60, 180, 360], ...recovery } },
      pricing: { list_price_cents: 13000, steps: [{ price_cents: 10000 }, { price_cents: 6000 }], extras: [pergunta] },
      ouviu_preco: true,
      falas_finais: "não cabe no meu bolso",
      feitas,
      last_inbound_at: ha(minutos + 10),
      last_outbound_at: ha(minutos),
    });
  const motivo = (pool: ReturnType<typeof poolCom>) =>
    JSON.stringify(pool.chamadas.find((c) => c.sql.includes("insert into job_queue"))?.params);

  it("⭐ Raiane: depois da pergunta de R$ 7, o passo de R$ 100 retoma a pergunta", async () => {
    const pool = poolCom([candidata(2, 181, { step_offers_cents: [null, null, 10000, 6000] })], {
      falas: ["O trabalho é R$ 130.", "Tenho um passo pequeno: uma pergunta por R$ 7."],
    });
    await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(motivo(pool)).toContain("Pergunta nova, por R$ 7");
    expect(motivo(pool)).not.toContain("R$ 100");
  });

  it("⭐ Francisco: o passo de 'quanto cabe' também retoma a pergunta", async () => {
    const pool = poolCom([candidata(1, 61, { step_asks_amount: [false, true, false, false] })], { falas: ["Uma pergunta por R$ 7."] });
    await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(motivo(pool)).toContain("Pergunta nova, por R$ 7");
    expect(motivo(pool)).not.toContain("quanto cabe pra você hoje");
  });

  it("com o trabalho de pé, a régua segue como era", async () => {
    const pool = poolCom([candidata(2, 181, { step_offers_cents: [null, null, 10000, 6000] })], { falas: ["O trabalho é R$ 130."] });
    await recuperarSilenciosos(pool as never, log, { agora: AGORA });
    expect(motivo(pool)).toContain("R$ 100");
  });
});

describe("fechou por hoje", () => {
  const REGUA = {
    ...RECUPERACAO_PADRAO,
    steps_minutes: [3, 60, 180, 360, 1260],
    step_offers_cents: [null, null, 10000, 6000, null],
    step_asks_amount: [false, true, false, false, true],
  };
  const base = (over: object) => silenciosa({ followup: { recovery: REGUA }, ...over });

  it("⭐ o caso da Mari: depois de 'Nao' a régua não recomeça os passos do dia", () => {
    const depoisDoNao = base({ falas_finais: "Nao", last_inbound_at: ha(70), last_outbound_at: ha(65) });
    expect(decidirChamada(depoisDoNao, AGORA, true)).toBeNull();
    expect(decidirChamada(base({ falas_finais: "Obrigada", last_inbound_at: ha(10), last_outbound_at: ha(5) }), AGORA, true)).toBeNull();
  });

  it("a mesma pessoa recebe a chamada do dia seguinte, uma vez", () => {
    const amanha = base({ falas_finais: "Não tenho esse $ agora", last_inbound_at: ha(1270), last_outbound_at: ha(1262) });
    expect(decidirChamada(amanha, AGORA, true)).toMatchObject({ kind: "step", step: 5 });
    expect(decidirChamada({ ...amanha, feitas: 1, ultima_em: ha(1) }, AGORA, true)).toBeNull();
  });

  it("a pergunta de quanto cabe que a agente acabou de fazer não se repete hoje", () => {
    const perguntou = base({ ultima_fala: "Me diz só quanto caberia hoje, mesmo que seja pouquinho.", falas_finais: "Em breve volto" });
    expect(decidirChamada(perguntou, AGORA, true)).toBeNull();
  });

  it("depois da pergunta de quanto cabe, a queda para R$ 100 segue na hora dela", () => {
    const aos3h = base({
      ultima_fala: "Quanto cabe pra você hoje?",
      falas_finais: "Sim",
      last_inbound_at: ha(200),
      last_outbound_at: ha(70),
      silence_since: ha(182),
      feitas: 2,
      ultima_em: ha(122),
    });
    expect(decidirChamada(aos3h, AGORA, true)).toMatchObject({ kind: "step", step: 3 });
  });

  it("quem segue na conversa continua com a régua normal", () => {
    expect(decidirChamada(base({ falas_finais: "Sim", ultima_fala: "Conseguiu copiar a chave do Pix?" }), AGORA, true)).toMatchObject({ step: 1 });
  });

  it("⭐ caso de 21/11: despedida seguida de 'Ok' não recebe os passos do dia", () => {
    const despedida = base({ falas_finais: "Obrigada, até mais tarde / Ok", ultima_fala: "Tá certo. Do jeito que der." });
    expect(decidirChamada(despedida, AGORA, true)).toBeNull();
  });

  it("⭐ caso de 21/11: quem já comprou não recebe os passos do dia, só o do dia seguinte", () => {
    expect(decidirChamada(base({ ja_pagou: true, falas_finais: "Sim" }), AGORA, true)).toBeNull();
    const amanha = base({ ja_pagou: true, falas_finais: "Sim", last_inbound_at: ha(1270), last_outbound_at: ha(1262) });
    expect(decidirChamada(amanha, AGORA, true)).toMatchObject({ kind: "step", step: 5 });
  });

  it("⭐ a agente se despediu ('Até mais tarde 🌙'): não há silêncio para recuperar hoje", () => {
    const encerrada = base({ falas_finais: "Ok", ultima_fala: "Combinado, minha flor. Até mais tarde. 🌙" });
    expect(decidirChamada(encerrada, AGORA, true)).toBeNull();
  });
});

describe("a régua dorme à noite", () => {
  // Faixa 08:00–21:00 em São Paulo (UTC−3). A pessoa calou às 20:50 e o 1º passo saiu às 20:53; o 2º (15 min) vence às 21:05, já fechado.
  const followup = { recovery: RECUPERACAO_PADRAO, send_window: { start: "08:00", end: "21:00", weekdays: [0, 1, 2, 3, 4, 5, 6] } };
  const noite = {
    followup,
    last_inbound_at: "2026-10-06T23:45:00Z",
    last_outbound_at: "2026-10-06T23:53:00Z",
    silence_since: "2026-10-06T23:50:00Z",
    feitas: 1,
    ultima_em: "2026-10-06T23:53:00Z",
  };

  it("⭐ o passo que venceu de madrugada sai na abertura, não morre por atraso", () => {
    expect(decidirChamada(silenciosa(noite), new Date("2026-10-07T07:00:00Z"), true)).toBeNull(); // 04:00, fechada
    expect(decidirChamada(silenciosa(noite), new Date("2026-10-07T11:05:00Z"), true)).toMatchObject({ kind: "step", step: 2 });
  });

  it("o passo seguinte respeita o intervalo contado da chamada da manhã", () => {
    const manha = { ...noite, feitas: 2, ultima_em: "2026-10-07T11:05:00Z" };
    expect(decidirChamada(silenciosa(manha), new Date("2026-10-07T13:10:00Z"), true)).toBeNull(); // 165 min desde as 08:05 = 10:50
    expect(decidirChamada(silenciosa(manha), new Date("2026-10-07T13:55:00Z"), true)).toMatchObject({ kind: "step", step: 3 });
  });

  it("acordada na abertura, a régua ainda respeita a folga de 3 h", () => {
    expect(decidirChamada(silenciosa(noite), new Date("2026-10-07T14:30:00Z"), true)).toBeNull(); // 11:30, 3 h 30 depois de abrir
  });
});
