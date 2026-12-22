/**
 * O WhatsApp que cobra vai para o app (22/12/2026, pedido do dono): com `so_app_quando_cobrado` ligado, a conversa
 * cujo último envio o provedor carimbou como cobrado tem a resposta guardada no app, e pelo canal sai só o aviso
 * — um por dia enquanto ela seguir escrevendo por lá (`lib/area-do-cliente/canal-da-resposta.ts`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  HORAS_ENTRE_AVISOS_DE_SAIDA,
  deveAvisar,
  respostaVaiParaAArea,
  textoDoAvisoDeSaida,
} from "@/lib/area-do-cliente/canal-da-resposta";
import { MARCA_DO_AVISO } from "@/lib/area-do-cliente/marcas";

/** Banco de mentira: cada tabela devolve as linhas dadas; a consulta encadeada é ignorada, só o resultado importa. */
function banco(t: { settings: unknown; ultimaMarca: string | null; ultimaEntrada?: Record<string, unknown> | null; contato?: Record<string, unknown> | null }): SupabaseClient {
  const consulta = (tabela: string) => {
    let soCobranca = false;
    const q: Record<string, unknown> = {};
    const fim = () => {
      if (tabela === "organizations") return { data: { slug: "mm", settings: t.settings }, error: null };
      if (tabela === "contacts") return { data: t.contato === undefined ? { phone_number: "5511999990000", wa_identity: null, wa_lid: null } : t.contato, error: null };
      if (tabela === "messages" && soCobranca) return { data: t.ultimaMarca ? [{ billing_type: t.ultimaMarca }] : [], error: null };
      if (tabela === "messages") return { data: t.ultimaEntrada ? [{ metadata: t.ultimaEntrada }] : [], error: null };
      return { data: [], error: null };
    };
    for (const m of ["select", "eq", "is", "order", "limit", "gte"]) q[m] = () => q;
    q.not = (col: string) => {
      if (col === "billing_type") soCobranca = true;
      return q;
    };
    q.maybeSingle = async () => fim();
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve(fim()).then(ok);
    return q;
  };
  return { from: consulta } as unknown as SupabaseClient;
}

const LIGADO = { area: { ativo: true, so_app_quando_cobrado: true } };
const args = { organizationId: "o", conversationId: "c", contactId: "k" };

describe("respostaVaiParaAArea com o canal cobrando", () => {
  const antes = process.env.NEXT_PUBLIC_APP_URL;
  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = "https://app.exemplo";
  });
  afterEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = antes;
  });

  it("último envio cobrado e a chave ligada: a resposta fica no app, mesmo ela tendo escrito pelo WhatsApp", async () => {
    expect(await respostaVaiParaAArea(banco({ settings: LIGADO, ultimaMarca: "regular" }), args)).toBe(true);
  });
  it("janela grátis (anúncio) ou provedor calado: segue pelo WhatsApp", async () => {
    expect(await respostaVaiParaAArea(banco({ settings: LIGADO, ultimaMarca: "free_entry_point" }), args)).toBe(false);
    expect(await respostaVaiParaAArea(banco({ settings: LIGADO, ultimaMarca: null }), args)).toBe(false);
  });
  it("chave desligada ou área desligada: nada muda", async () => {
    expect(await respostaVaiParaAArea(banco({ settings: { area: { ativo: true } }, ultimaMarca: "regular" }), args)).toBe(false);
    expect(await respostaVaiParaAArea(banco({ settings: { area: { ativo: false, so_app_quando_cobrado: true } }, ultimaMarca: "regular" }), args)).toBe(false);
  });
  it("sem endereço público o aviso não sairia: a resposta segue pelo canal em vez de virar silêncio", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "";
    expect(await respostaVaiParaAArea(banco({ settings: LIGADO, ultimaMarca: "regular" }), args)).toBe(false);
  });
  it("o próprio aviso sai sempre pelo canal", async () => {
    expect(await respostaVaiParaAArea(banco({ settings: LIGADO, ultimaMarca: "regular" }), { ...args, metadata: { [MARCA_DO_AVISO]: true } })).toBe(false);
  });
});

describe("o aviso de quem está no canal que cobra", () => {
  const agora = new Date("2026-12-22T15:00:00Z");
  const h = (horas: number) => new Date(agora.getTime() - horas * 3_600_000).toISOString();
  const base = { vistoEm: null, avisadoEm: h(1), ultimaEntradaEm: h(0.01), ultimaEntradaPeloCanalEm: h(0.01), canalExigeJanela: true };

  it("volta uma vez por dia enquanto ela segue escrevendo pelo WhatsApp sem abrir o app", () => {
    expect(deveAvisar({ ...base, repetirDepoisDeHoras: HORAS_ENTRE_AVISOS_DE_SAIDA }, agora)).toBe(false);
    expect(deveAvisar({ ...base, avisadoEm: h(HORAS_ENTRE_AVISOS_DE_SAIDA + 1), repetirDepoisDeHoras: HORAS_ENTRE_AVISOS_DE_SAIDA }, agora)).toBe(true);
  });
  it("fora do canal que cobra, continua um aviso só até ela voltar ao app", () => {
    expect(deveAvisar({ ...base, avisadoEm: h(HORAS_ENTRE_AVISOS_DE_SAIDA + 1) }, agora)).toBe(false);
  });
  it("diz que a resposta está no app e que o número vai sair do ar, sem oferta", () => {
    const t = textoDoAvisoDeSaida("Maria Clara", "https://app/x");
    expect(t).toBe(
      "Maria, te respondi no seu app 🌙 Este número vai sair do ar em breve. Pra gente não perder o contato, continua a conversa comigo por lá: https://app/x",
    );
    expect(t).not.toMatch(/R\$|pix/i);
  });
});

describe("quem só existe no app (chegou pelo anúncio do chat, sem telefone)", () => {
  const SEM = { phone_number: null, wa_identity: null, wa_lid: null };
  it("recebe tudo no app — até o envio que pedia o canal", async () => {
    expect(await respostaVaiParaAArea(banco({ settings: {}, ultimaMarca: null, contato: SEM }), args)).toBe(true);
    expect(await respostaVaiParaAArea(banco({ settings: {}, ultimaMarca: null, contato: SEM }), { ...args, metadata: { entrega: "canal" } })).toBe(true);
  });
  it("com telefone, ou sem saber quem é, segue a regra de sempre", async () => {
    expect(await respostaVaiParaAArea(banco({ settings: {}, ultimaMarca: null }), { ...args, metadata: { entrega: "canal" } })).toBe(false);
    expect(await respostaVaiParaAArea(banco({ settings: {}, ultimaMarca: null, contato: null }), args)).toBe(false);
    expect(await respostaVaiParaAArea(banco({ settings: {}, ultimaMarca: null, contato: { phone_number: null, wa_identity: null, wa_lid: "123@lid" } }), { ...args, metadata: { entrega: "canal" } })).toBe(false);
  });
});
