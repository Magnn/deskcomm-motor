/**
 * ATENDIMENTO DAS CLIENTES NO APP — fase 1 (20/12/2026, pedido do dono).
 *
 * 1. "Perdi o app", "me envia o app", "qual nome do app" pedem o link de entrada. A agente mandava baixar numa loja
 *    de aplicativos, e a área é um site.
 * 2. A resposta no chat do app chega como notificação no celular de quem ligou o aviso, sem passar pelo WhatsApp.
 * 3. O app convida para o aviso já na primeira entrada de quem comprou ou conversa por lá.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ vapid: true }));
vi.mock("@/lib/notifications/vapid", () => ({
  vapidPronto: () => h.vapid,
  vapidPublica: () => "BChavePublicaDeExemplo",
  vapidSubject: async () => "mailto:suporte@exemplo.test",
}));

import { avisoDaRespostaNoApp, convidarParaOAviso } from "@/lib/area-do-cliente/avisos";
import { avisarOContato } from "@/lib/area-do-cliente/avisos-servidor";
import { paragrafoDoLinkDaArea, pediuOLinkDaArea } from "@/lib/area-do-cliente/link-na-conversa";

beforeEach(() => {
  h.vapid = true;
});

const dela = (body: string) => ({ direction: "inbound", body });

describe("ela pede o app de volta", () => {
  it("⭐ as falas medidas pedem o link", () => {
    for (const f of ["Eu perdi o app", "Me envia o app", "Qual nome do app", "Não tenho o mais o app", "Só preciso do app de novo", "Como eu faço pra te levar pro app.? Para poder converçar..."])
      expect(pediuOLinkDaArea([dela(f)]), f).toBe(true);
  });

  it("app do banco, aplicativo de namoro e 'meu aplicativo' são outra coisa", () => {
    for (const f of [
      "Não consigo entrar app do banco",
      "eu não tenho aplicativo",
      "O dificil é isso eu estou com meu aplicativo bloqueado",
      "quero paz, que ele se convença que não da pra ficar naquele aplicativo",
      "conheci no aplicativo de namoro",
      "vou ter que esperar o aplicativo da caixa voltar a funcionar",
      "Não refiro o app",
    ])
      expect(pediuOLinkDaArea([dela(f)]), f).toBe(false);
  });
});

describe("o convite de quem comprou", () => {
  it("diz o que ela ganha no app, pede o aviso e nunca fala em loja nem no fim do WhatsApp", () => {
    const t = paragrafoDoLinkDaArea();
    expect(t).toMatch(/atendimento comigo fica no seu app/);
    expect(t).toMatch(/ativa o aviso/);
    expect(t).not.toMatch(/loja|baixar|whatsapp|zap/i);
  });
});

describe("o aviso da resposta no celular", () => {
  it("uma notificação só (tag fixa) que abre a conversa", () => {
    const a = avisoDaRespostaNoApp({ titulo: "Meu Mistério", slug: "cigana", quem: "Cigana Esmeralda" });
    expect(a).toMatchObject({ title: "Meu Mistério", tag: "area-conversa", href: "/c/cigana?aba=conversa" });
    // O texto aprovado pelo dono em 22/12/2026, palavra por palavra ("A Cigana te respondeu."), com o nome da guia.
    expect(a.body).toBe("Cigana Esmeralda te respondeu.");
    expect(avisoDaRespostaNoApp({ titulo: "", slug: "cigana", quem: null, entregaDoTrabalho: true }).body).toMatch(/próxima etapa/);
  });

  const banco = (aparelhos: Array<{ id: string; endpoint: string }>, apagados: string[]) =>
    ({
      from: () => {
        const filtros: Record<string, unknown> = {};
        const c = {
          select: () => c,
          eq: (k: string, v: unknown) => ((filtros[k] = v), c),
          limit: async () => ({ data: aparelhos.map((a) => ({ ...a, p256dh: "p", auth: "a" })), error: null }),
          delete: () => ({ eq: (_k: string, id: string) => ({ eq: async () => (apagados.push(id), { error: null }) }) }),
        };
        return c;
      },
    }) as never;

  it("⭐ manda a todos os aparelhos dela e conta quantos receberam; aparelho cancelado sai", async () => {
    const apagados: string[] = [];
    const enviados: string[] = [];
    const n = await avisarOContato(
      banco([{ id: "a1", endpoint: "https://push/1" }, { id: "a2", endpoint: "https://push/2" }], apagados),
      { organizationId: "org", contactId: "c", corpo: "{}" },
      async (i) => {
        if (i.endpoint.endsWith("2")) throw Object.assign(new Error("gone"), { statusCode: 410 });
        enviados.push(i.endpoint);
      },
    );
    expect(n).toBe(1);
    expect(enviados).toEqual(["https://push/1"]);
    expect(apagados).toEqual(["a2"]);
  });

  it("sem chaves de aviso na instalação, ninguém recebe (quem chama cai no aviso pelo canal)", async () => {
    h.vapid = false;
    const enviar = vi.fn();
    expect(await avisarOContato(banco([{ id: "a1", endpoint: "x" }], []), { organizationId: "org", contactId: "c", corpo: "{}" }, enviar)).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
  });
});

describe("quando o app convida para o aviso", () => {
  it("⭐ quem comprou ou conversa pelo app é convidada já na primeira entrada", () => {
    const primeira = { diasDeVisita: 1, jaViuValor: false };
    expect(convidarParaOAviso(primeira)).toBe(false);
    expect(convidarParaOAviso({ ...primeira, comprou: true })).toBe(true);
    expect(convidarParaOAviso({ ...primeira, conversaPeloApp: true })).toBe(true);
  });
});
