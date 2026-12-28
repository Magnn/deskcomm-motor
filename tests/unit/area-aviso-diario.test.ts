/**
 * O APP E O AVISO DIÁRIO DA ÁREA (pedido do dono em 19/10/2026: um motivo diário de voltar que não
 * dependa do WhatsApp).
 *
 * O que este arquivo guarda:
 *  - o aviso sai na HORA DELA (quando ela mais abre a área; sem visitas, a hora da empresa), nunca no silêncio da
 *    noite (22h–8h), não sai para quem já veio hoje, e no máximo uma vez por dia por aparelho (22/12/2026);
 *  - os textos aprovados pelo dono, palavra por palavra, e nenhum fala de outra pessoa na tela bloqueada;
 *  - a resposta da guia que chegou de noite e ela não leu é avisada às 8h, e conta como o aviso do dia;
 *  - o "Agora não" do pedido na conversa adia para outro dia, e depois de três recusas não volta;
 *  - a rodada só olha empresas com o aviso ligado, marca o dia ANTES de mandar e apaga o aparelho que
 *    cancelou a inscrição (404/410);
 *  - a rota guarda a inscrição só com os avisos ligados e de quem está na área.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  vapid: true,
  config: { avisos: { ativo: true, hora: 8 } } as Record<string, unknown>,
  upserts: [] as unknown[],
  eventos: [] as unknown[],
}));

vi.mock("@/lib/notifications/vapid", () => ({
  vapidPronto: () => h.vapid,
  vapidPublica: () => "BChavePublicaDeExemplo",
  vapidSubject: async () => "mailto:suporte@exemplo.test",
}));
vi.mock("@/lib/ai/dispatcher/rate-limit", () => ({ checkRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/area-do-cliente/eventos", () => ({ registrarEvento: vi.fn(async (_a: unknown, e: unknown) => void h.eventos.push(e)) }));
vi.mock("@/lib/area-do-cliente/http", () => ({
  NAO_ENCONTRADA: () => new Response("não", { status: 404 }),
  contextoDaArea: async () => ({
    org: { id: "org-1", slug: "magno", nome: "Cigana", fuso: "America/Rio_Branco", config: h.config },
    sessao: { contactId: "contato-1", sessaoId: "sessao-1" },
    admin: { from: () => ({ upsert: async (linha: unknown) => (h.upserts.push(linha), { error: null }) }) },
  }),
}));

import {
  VEZES_DO_AGORA_NAO,
  adiarPedido,
  avisoDaRespostaNoApp,
  avisoDoDia,
  convidarParaOAviso,
  deveAvisarAgora,
  emSilencio,
  horaDela,
  lerAdiamento,
  pedidoAdiado,
} from "@/lib/area-do-cliente/avisos";
import { enviarAvisosDoDia } from "@/lib/area-do-cliente/avisos-servidor";

beforeEach(() => {
  h.vapid = true;
  h.config = { avisos: { ativo: true, hora: 8 } };
  h.upserts = [];
  h.eventos = [];
});

describe("regras do aviso", () => {
  it("só na hora marcada e uma vez por dia", () => {
    const base = { horaDoAviso: 8, hojeLocal: "2026-10-19" };
    expect(deveAvisarAgora({ ...base, horaLocal: 8, ultimoAvisoDia: null })).toBe(true);
    expect(deveAvisarAgora({ ...base, horaLocal: 8, ultimoAvisoDia: "2026-10-18" })).toBe(true);
    expect(deveAvisarAgora({ ...base, horaLocal: 8, ultimoAvisoDia: "2026-10-19" })).toBe(false);
    expect(deveAvisarAgora({ ...base, horaLocal: 9, ultimoAvisoDia: null })).toBe(false);
  });

  it("⭐ o convite vem depois do valor: nunca na primeira visita sem ter visto nada", () => {
    expect(convidarParaOAviso({ diasDeVisita: 1, jaViuValor: false })).toBe(false);
    expect(convidarParaOAviso({ diasDeVisita: 2, jaViuValor: false })).toBe(true);
    expect(convidarParaOAviso({ diasDeVisita: 1, jaViuValor: true })).toBe(true);
  });

  it("o texto convida e volta para a área marcando que veio do aviso", () => {
    const a = avisoDoDia({ titulo: "Cigana Esmeralda", slug: "magno", temCartaDoDia: true });
    expect(a).toMatchObject({ title: "Cigana Esmeralda", href: "/c/magno?de=aviso" });
    expect(a.body).toContain("carta de hoje");
    expect(a.body).not.toMatch(/perdeu|última chance|corra/i);
  });

  it("⭐ os textos aprovados, palavra por palavra: a carta virada, a carta que esperou, a resposta", () => {
    const base = { titulo: "Meu Mistério", slug: "magno", temCartaDoDia: true };
    expect(avisoDoDia({ ...base, diasSemVir: 1 }).body).toBe("Sua carta de hoje está virada para baixo.");
    expect(avisoDoDia({ ...base, diasSemVir: 3 }).body).toBe("Sua carta te esperou. Sem pressa.");
    expect(avisoDaRespostaNoApp({ titulo: "Meu Mistério", slug: "magno", quem: "Cigana Esmeralda" }).body).toBe("Cigana Esmeralda te respondeu.");
  });

  it("⭐ a tela bloqueada nunca fala de outra pessoa nem cobra", () => {
    const base = { titulo: "Meu Mistério", slug: "magno" };
    const corpos = [
      avisoDoDia({ ...base, temCartaDoDia: true, diasSemVir: 0 }).body,
      avisoDoDia({ ...base, temCartaDoDia: true, diasSemVir: 10 }).body,
      avisoDoDia({ ...base, temCartaDoDia: false }).body,
      avisoDaRespostaNoApp({ ...base, quem: "Cigana Esmeralda" }).body,
      avisoDaRespostaNoApp({ ...base, quem: null, entregaDoTrabalho: true }).body,
    ];
    for (const c of corpos) {
      expect(c).not.toMatch(/\b(ele|dele|ex|marido|namorado|amor|traição)\b/i);
      expect(c).not.toMatch(/perdeu|última chance|corra|só hoje|acaba/i);
    }
  });

  it("⭐ a hora dela: a que mais aparece nas visitas, dentro das 8h–21h; sem visita, a da empresa", () => {
    expect(horaDela([], 8)).toBe(8);
    expect(horaDela([19, 19, 8], 8)).toBe(19);
    expect(horaDela([10, 15], 8)).toBe(10); // empate: a mais cedo
    expect(horaDela([23, 23, 19], 8)).toBe(21); // de madrugada não: a última hora permitida
    expect(horaDela([6, 6], 8)).toBe(8);
    expect(horaDela([], 6)).toBe(8); // a hora da empresa também respeita o silêncio
  });

  it("o silêncio da noite: das 22h às 8h", () => {
    expect([22, 23, 0, 3, 7].every(emSilencio)).toBe(true);
    expect([8, 12, 21].some(emSilencio)).toBe(false);
  });

  it("⭐ o 'Agora não' da conversa adia para outro dia; três recusas e o pedido não volta", () => {
    const hoje = "2026-12-22";
    const uma = adiarPedido(null, hoje);
    expect(uma).toEqual({ dia: hoje, vezes: 1 });
    expect(pedidoAdiado(uma, hoje)).toBe(true);
    expect(pedidoAdiado(uma, "2026-12-23")).toBe(false);
    const tres = adiarPedido(adiarPedido(uma, "2026-12-23"), "2026-12-24");
    expect(tres.vezes).toBe(VEZES_DO_AGORA_NAO);
    expect(pedidoAdiado(tres, "2026-12-30")).toBe(true);
    // O "1" de antes (escondido para sempre) vira uma recusa antiga: o pedido volta.
    expect(pedidoAdiado(lerAdiamento("1"), hoje)).toBe(false);
    expect(lerAdiamento(JSON.stringify(uma))).toEqual(uma);
    expect(lerAdiamento(null)).toBeNull();
    expect(lerAdiamento("{lixo")).toBeNull();
  });
});

/**
 * Um banco de mentira para a rodada: empresas, aparelhos, as visitas (`area_eventos`), as respostas guardadas no app
 * (`messages`) e o que foi marcado/apagado.
 */
function bancoDaRodada(
  aparelhos: Array<{ id: string; ultimo_aviso_dia: string | null; contact_id?: string }>,
  extra: { visitas?: Array<{ contact_id: string; created_at: string }>; respostas?: Array<{ contact_id: string; created_at: string; metadata?: Record<string, unknown> }> } = {},
) {
  const marcados: string[] = [];
  const apagados: string[] = [];
  const org = {
    id: "org-1",
    slug: "magno",
    display_name: "Cigana",
    timezone: "America/Sao_Paulo",
    settings: { area: { ativo: true, carta_do_dia: true, guia: { nome: "Cigana Esmeralda" }, avisos: { ativo: true, hora: 8 } } },
  };
  const leitura = (linhas: unknown[]) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "gte", "in", "is"]) q[k] = () => q;
    q.limit = async () => ({ data: linhas, error: null });
    return q;
  };
  const admin = {
    from: (tabela: string) => {
      if (tabela === "organizations") {
        const q = { select: () => q, filter: () => q, is: async () => ({ data: [org], error: null }) };
        return q;
      }
      if (tabela === "area_eventos") return leitura(extra.visitas ?? []);
      if (tabela === "messages") return leitura((extra.respostas ?? []).map((r) => ({ metadata: { entrega: "area" }, ...r })));
      let alvo = "";
      let acao = "";
      const q: Record<string, unknown> = {};
      q.select = () => (acao === "update" ? Promise.resolve({ data: marcados.includes(alvo) ? [{ id: alvo }] : [], error: null }) : q);
      q.eq = (c: string, v: string) => {
        if (c === "id") {
          alvo = v;
          if (acao === "update") marcados.push(v);
          if (acao === "delete") {
            apagados.push(v);
            return Promise.resolve({ error: null });
          }
        }
        return q;
      };
      q.limit = async () => ({
        data: aparelhos.map((a) => ({ contact_id: "c1", ...a, endpoint: `https://push/${a.id}`, p256dh: "p".repeat(20), auth: "a".repeat(12) })),
      });
      q.update = () => ((acao = "update"), q);
      q.delete = () => ((acao = "delete"), q);
      q.or = () => q;
      return q;
    },
  };
  return { admin: admin as never, marcados, apagados };
}

describe("a rodada do aviso diário", () => {
  const AS_8_EM_SAO_PAULO = new Date("2026-10-19T11:10:00Z");

  it("⭐ na hora marcada: um aviso por aparelho que ainda não recebeu hoje", async () => {
    const { admin, marcados } = bancoDaRodada([
      { id: "a1", ultimo_aviso_dia: null },
      { id: "a2", ultimo_aviso_dia: "2026-10-19" },
    ]);
    const enviados: string[] = [];
    const r = await enviarAvisosDoDia(admin, AS_8_EM_SAO_PAULO, async (i, corpo) => {
      enviados.push(i.endpoint);
      expect(JSON.parse(corpo)).toMatchObject({ href: "/c/magno?de=aviso", icon: "/c/magno/icone" });
    });
    expect(r).toMatchObject({ organizacoes: 1, enviados: 1 });
    expect(enviados).toEqual(["https://push/a1"]);
    expect(marcados).toEqual(["a1"]);
  });

  it("fora da hora marcada: nada", async () => {
    const { admin } = bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }]);
    const enviar = vi.fn();
    const r = await enviarAvisosDoDia(admin, new Date("2026-10-19T15:10:00Z"), enviar);
    expect(r.enviados).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("aparelho que cancelou a inscrição (410): é apagado", async () => {
    const { admin, apagados } = bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }]);
    const r = await enviarAvisosDoDia(admin, AS_8_EM_SAO_PAULO, async () => {
      throw Object.assign(new Error("gone"), { statusCode: 410 });
    });
    expect(r).toMatchObject({ enviados: 0, removidos: 1 });
    expect(apagados).toEqual(["a1"]);
  });

  it("sem chaves de push na instalação: nem consulta", async () => {
    h.vapid = false;
    const r = await enviarAvisosDoDia({ from: vi.fn() } as never, AS_8_EM_SAO_PAULO, vi.fn());
    expect(r.organizacoes).toBe(0);
  });

  /** Uma rodada e o que saiu: o corpo de cada aviso, por aparelho. */
  async function rodar(agora: Date, banco: ReturnType<typeof bancoDaRodada>) {
    const corpos: Array<{ body: string; tag: string }> = [];
    const r = await enviarAvisosDoDia(banco.admin, agora, async (_i, corpo) => void corpos.push(JSON.parse(corpo)));
    return { r, corpos };
  }
  const AS_19_EM_SAO_PAULO = new Date("2026-10-19T22:10:00Z");
  const AS_19_DE_SAO_PAULO_NO_DIA = (dia: string) => ({ contact_id: "c1", created_at: `2026-10-${dia}T22:05:00Z` });

  it("⭐ a hora dela: quem costuma vir às 19h recebe às 19h, não às 8h", async () => {
    const visitas = ["14", "15", "17"].map(AS_19_DE_SAO_PAULO_NO_DIA);
    const as8 = await rodar(AS_8_EM_SAO_PAULO, bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }], { visitas }));
    expect(as8.corpos).toEqual([]);
    const as19 = await rodar(AS_19_EM_SAO_PAULO, bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }], { visitas }));
    expect(as19.corpos).toEqual([expect.objectContaining({ body: "Sua carta de hoje está virada para baixo.", tag: "area-do-dia" })]);
  });

  it("⭐ quem já veio hoje não recebe o aviso do dia", async () => {
    const hojeAs7 = { contact_id: "c1", created_at: "2026-10-19T10:30:00Z" };
    const { corpos } = await rodar(AS_8_EM_SAO_PAULO, bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }], { visitas: [hojeAs7] }));
    expect(corpos).toEqual([]);
  });

  it("sem vir há 3 dias ou mais: a carta esperou, sem cobrança", async () => {
    const haQuatroDias = { contact_id: "c1", created_at: "2026-10-15T11:00:00Z" };
    const { corpos } = await rodar(AS_8_EM_SAO_PAULO, bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }], { visitas: [haQuatroDias] }));
    expect(corpos.map((c) => c.body)).toEqual(["Sua carta te esperou. Sem pressa."]);
  });

  it("⭐ no silêncio da noite a rodada não manda nada, nem a quem costuma vir tarde", async () => {
    const as23 = new Date("2026-10-20T02:10:00Z");
    const tarde = [{ contact_id: "c1", created_at: "2026-10-18T02:00:00Z" }]; // 23h em São Paulo
    const { r, corpos } = await rodar(as23, bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }], { visitas: tarde }));
    expect(r.organizacoes).toBe(0);
    expect(corpos).toEqual([]);
  });

  it("⭐ a resposta da noite que ela não leu sai às 8h, e é o aviso do dia dela", async () => {
    const as3DaManha = { contact_id: "c1", created_at: "2026-10-19T06:00:00Z" };
    const banco = bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }], { visitas: ["14", "15"].map(AS_19_DE_SAO_PAULO_NO_DIA), respostas: [as3DaManha] });
    const { corpos } = await rodar(AS_8_EM_SAO_PAULO, banco);
    expect(corpos).toEqual([expect.objectContaining({ body: "Cigana Esmeralda te respondeu.", tag: "area-conversa" })]);
    expect(banco.marcados).toEqual(["a1"]);
  });

  it("resposta guardada de dia não é da noite: segue o aviso do dia na hora dela", async () => {
    const as15DeOntem = { contact_id: "c1", created_at: "2026-10-18T18:00:00Z" };
    const { corpos } = await rodar(AS_8_EM_SAO_PAULO, bancoDaRodada([{ id: "a1", ultimo_aviso_dia: null }], { respostas: [as15DeOntem] }));
    expect(corpos.map((c) => c.tag)).toEqual(["area-do-dia"]);
  });

  it("quem já recebeu hoje (a resposta da noite, às 8h) não recebe de novo na hora dela", async () => {
    const visitas = ["14", "15", "17"].map(AS_19_DE_SAO_PAULO_NO_DIA);
    const { corpos } = await rodar(AS_19_EM_SAO_PAULO, bancoDaRodada([{ id: "a1", ultimo_aviso_dia: "2026-10-19" }], { visitas }));
    expect(corpos).toEqual([]);
  });
});

async function inscrever(corpo: unknown) {
  const { POST } = await import("@/app/api/v1/area/publica/[org]/avisos/route");
  const res = await POST(
    new NextRequest("https://area.test/api/v1/area/publica/magno/avisos", { method: "POST", body: JSON.stringify(corpo) }),
    { params: Promise.resolve({ org: "magno" }) },
  );
  return res.status;
}

describe("POST /avisos", () => {
  const INSCRICAO = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p".repeat(40), auth: "a".repeat(16) } };

  it("guarda a inscrição deste aparelho e registra que ligou", async () => {
    expect(await inscrever(INSCRICAO)).toBe(200);
    expect(h.upserts).toEqual([expect.objectContaining({ organization_id: "org-1", contact_id: "contato-1", endpoint: INSCRICAO.endpoint })]);
    expect(h.eventos).toEqual([expect.objectContaining({ tipo: "aviso_ligado" })]);
  });

  it("avisos desligados na empresa ou inscrição sem https: recusa", async () => {
    expect(await inscrever({ ...INSCRICAO, endpoint: "http://inseguro.test/x" })).toBe(422);
    h.config = {};
    expect(await inscrever(INSCRICAO)).toBe(404);
    expect(h.upserts).toEqual([]);
  });
});
