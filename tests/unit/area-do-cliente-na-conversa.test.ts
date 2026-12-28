import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  MARCA_DA_AREA,
  REF_DA_CONVERSA,
  esfriouSemPagar,
  jaComprou,
  linkDaAreaNoLugarDaMarca,
  PEDIDO_DO_LINK_DA_AREA,
  paragrafoDoLinkDaArea,
  pediuOLinkDaArea,
  podeReceberOLinkDaArea,
  respostaAceitaOLinkDaArea,
  temMarcaDaArea,
} from "@/lib/area-do-cliente/link-na-conversa";
import { FORMA_DO_TOKEN } from "@/lib/area-do-cliente/token";

/**
 * O link da área dentro da conversa: a agente escreve a marca, o envio cria o convite e troca a marca
 * pelo link pessoal. Um convite por dia até ela usar o chat do app, só para quem pagou, e a marca crua nunca sai.
 */

interface Estado {
  settings: unknown;
  slug: string;
  eventos: Array<Record<string, unknown>>;
  convites: Array<Record<string, unknown>>;
  /** Entradas no chat: `origem` = `metadata.origem`. */
  mensagens?: Array<Record<string, unknown>>;
  falhaNoConvite?: boolean;
}

/** O mínimo do cliente do Supabase que a peça usa: select encadeado e insert. */
function bancoFalso(e: Estado): SupabaseClient {
  const consulta = (tabela: string) => {
    const filtros: Record<string, unknown> = {};
    let aPartirDe: string | null = null;
    const casa = (x: Record<string, unknown>) =>
      Object.entries(filtros).every(([k, v]) => (k === "metadata->>origem" ? x.origem : x[k]) === v) &&
      (aPartirDe === null || (typeof x.created_at === "string" && x.created_at >= aPartirDe));
    const linhas = () => {
      if (tabela === "organizations") return [{ settings: e.settings, slug: e.slug }];
      if (tabela === "area_eventos") return e.eventos.filter(casa);
      if (tabela === "messages") return (e.mensagens ?? []).filter(casa);
      return [];
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => {
        if (k !== "id") filtros[k] = v;
        return q;
      },
      gte: (_k: string, v: string) => {
        aPartirDe = v;
        return q;
      },
      limit: async () => ({ data: linhas(), error: null }),
      maybeSingle: async () => ({ data: linhas()[0] ?? null, error: null }),
    };
    return q;
  };
  return {
    from: (tabela: string) => ({
      ...consulta(tabela),
      insert: async (linha: Record<string, unknown>) => {
        if (tabela === "area_convites") {
          if (e.falhaNoConvite) return { error: { message: "falhou" } };
          e.convites.push(linha);
        }
        if (tabela === "area_eventos") e.eventos.push(linha);
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient;
}

const LIGADA = { area: { ativo: true } };
const COM_CARTA = { area: { ativo: true, carta_do_dia: true } };
const estado = (over: Partial<Estado> = {}): Estado => ({ settings: LIGADA, slug: "magno", eventos: [], convites: [], ...over });
const ORG = "org-1";
const ANA = "ana";
const PAGOU = ["pago", "produto:abertura-do-coracao"];
const ORIGEM = "https://desk.exemplo.com";
const AGORA = new Date("2026-12-14T15:00:00Z");
const HA = (horas: number) => new Date(AGORA.getTime() - horas * 3_600_000).toISOString();

describe("quem recebe o bloco", () => {
  it("pagou, área ligada e nunca recebeu pela conversa: sim", async () => {
    expect(await podeReceberOLinkDaArea(bancoFalso(estado()), { organizationId: ORG, contactId: ANA, tags: PAGOU })).toBe(true);
  });

  it("não pagou, área desligada ou já recebeu o convite hoje: não", async () => {
    expect(await podeReceberOLinkDaArea(bancoFalso(estado()), { organizationId: ORG, contactId: ANA, tags: [] })).toBe(false);
    expect(
      await podeReceberOLinkDaArea(bancoFalso(estado({ settings: { area: { ativo: false } } })), { organizationId: ORG, contactId: ANA, tags: PAGOU }),
    ).toBe(false);
    const jaRecebeu = estado({
      eventos: [{ organization_id: ORG, contact_id: ANA, tipo: "convite_criado", ref: REF_DA_CONVERSA, created_at: HA(3) }],
    });
    expect(await podeReceberOLinkDaArea(bancoFalso(jaRecebeu), { organizationId: ORG, contactId: ANA, tags: PAGOU, agora: AGORA })).toBe(false);
  });

  it("⭐ ela PEDIU o link (botão da tela de entrada): vai na hora, mesmo com convite recente ou uso do app (16/12/2026)", async () => {
    const recente = estado({
      eventos: [{ organization_id: ORG, contact_id: ANA, tipo: "convite_criado", ref: REF_DA_CONVERSA, created_at: HA(3) }],
      mensagens: [{ organization_id: ORG, contact_id: ANA, direction: "inbound", origem: "area", created_at: HA(24) }],
    });
    expect(await podeReceberOLinkDaArea(bancoFalso(recente), { organizationId: ORG, contactId: ANA, tags: PAGOU, agora: AGORA, pediu: true })).toBe(true);
    // Pedir não fura o resto: sem compra numa área sem a carta do dia, ou com a área desligada, não.
    expect(await podeReceberOLinkDaArea(bancoFalso(estado()), { organizationId: ORG, contactId: ANA, tags: [], pediu: true })).toBe(false);
    // Sem compra, onde a carta do dia está ligada: vai (18/12/2026, o app para quem ainda não comprou).
    expect(await podeReceberOLinkDaArea(bancoFalso(estado({ settings: COM_CARTA })), { organizationId: ORG, contactId: ANA, tags: [], pediu: true })).toBe(true);
    expect(
      await podeReceberOLinkDaArea(bancoFalso(estado({ settings: { area: { ativo: false } } })), { organizationId: ORG, contactId: ANA, tags: PAGOU, pediu: true }),
    ).toBe(false);
  });

  it("pediuOLinkDaArea: o texto do botão e os jeitos dela de pedir; só nas falas ainda sem resposta", () => {
    const dela = (body: string) => ({ direction: "inbound", body });
    expect(pediuOLinkDaArea([dela(PEDIDO_DO_LINK_DA_AREA)])).toBe(true);
    expect(pediuOLinkDaArea([dela("manda o link da minha área por favor")])).toBe(true);
    expect(pediuOLinkDaArea([dela("não consigo acessar a area")])).toBe(true);
    expect(pediuOLinkDaArea([dela("manda o link pra eu pagar")])).toBe(false);
    // O texto pronto do botão em cada idioma da área (lib/i18n/area/*.ts e o espanhol do dicionário).
    for (const pronto of [
      "Quiero entrar en mi área de Meu Mistério",
      "I want to enter my Meu Mistério area",
      "Je veux entrer dans mon espace Meu Mistério",
      "Voglio entrare nella mia area Meu Mistério",
      "Ich möchte mich in meinen Meu Mistério-Bereich einloggen",
    ])
      expect(pediuOLinkDaArea([dela(pronto)]), pronto).toBe(true);
    expect(pediuOLinkDaArea([dela("qual a área da sua leitura?")])).toBe(false);
    expect(pediuOLinkDaArea([dela(PEDIDO_DO_LINK_DA_AREA), { direction: "outbound", body: "Aqui está" }])).toBe(false);
  });

  it("⭐ insiste: recebeu ontem e ainda não usa o app, recebe de novo hoje (14/12/2026)", async () => {
    const ontem = estado({
      eventos: [{ organization_id: ORG, contact_id: ANA, tipo: "convite_criado", ref: REF_DA_CONVERSA, created_at: HA(26) }],
    });
    expect(await podeReceberOLinkDaArea(bancoFalso(ontem), { organizationId: ORG, contactId: ANA, tags: PAGOU, agora: AGORA })).toBe(true);
  });

  it("⭐ já usa o app (escreveu pela área nos últimos 30 dias): o convite para", async () => {
    const usa = estado({
      mensagens: [{ organization_id: ORG, contact_id: ANA, direction: "inbound", origem: "area", created_at: HA(24 * 5) }],
    });
    expect(await podeReceberOLinkDaArea(bancoFalso(usa), { organizationId: ORG, contactId: ANA, tags: PAGOU, agora: AGORA })).toBe(false);
    const faz40Dias = estado({
      mensagens: [{ organization_id: ORG, contact_id: ANA, direction: "inbound", origem: "area", created_at: HA(24 * 40) }],
    });
    expect(await podeReceberOLinkDaArea(bancoFalso(faz40Dias), { organizationId: ORG, contactId: ANA, tags: PAGOU, agora: AGORA })).toBe(true);
    const peloZap = estado({
      mensagens: [{ organization_id: ORG, contact_id: ANA, direction: "inbound", origem: null, created_at: HA(1) }],
    });
    expect(await podeReceberOLinkDaArea(bancoFalso(peloZap), { organizationId: ORG, contactId: ANA, tags: PAGOU, agora: AGORA })).toBe(true);
  });

  it("controle: o convite feito à mão na tela (sem ref) não conta como enviado pela conversa", async () => {
    const naTela = estado({ eventos: [{ organization_id: ORG, contact_id: ANA, tipo: "convite_criado", ref: null }] });
    expect(await podeReceberOLinkDaArea(bancoFalso(naTela), { organizationId: ORG, contactId: ANA, tags: PAGOU })).toBe(true);
  });

  it("⭐ compra avulsa pela Stripe (extra:corte-de-lacos) também dá direito ao link (30/10/2026)", async () => {
    expect(jaComprou(["extra:corte-de-lacos"])).toBe(true);
    expect(jaComprou(["pago"])).toBe(true);
    expect(jaComprou(["produto:x", "lead"])).toBe(false);
    expect(await podeReceberOLinkDaArea(bancoFalso(estado()), { organizationId: ORG, contactId: ANA, tags: ["extra:pergunta-nova"] })).toBe(true);
  });
});

/**
 * O LINK SAI PELO CÓDIGO (30/10/2026): dependendo do juízo do modelo ("quando a conversa estiver tranquila"),
 * 1 de 26 compradoras recebeu o link em 10 dias. O parágrafo é anexado ao fim da primeira resposta que não cobra.
 */
describe("o parágrafo anexado pelo código", () => {
  it("leva a marca, que o envio troca pelo link", () => {
    expect(paragrafoDoLinkDaArea()).toContain(MARCA_DA_AREA);
  });

  it("não vai junto de cobrança nem duplica a marca", () => {
    expect(respostaAceitaOLinkDaArea("Que bom que deu certo! Já começo seu trabalho hoje.")).toBe(true);
    expect(respostaAceitaOLinkDaArea("São R$ 37, no Pix ou cartão.")).toBe(false);
    expect(respostaAceitaOLinkDaArea("Toque no link: https://buy.stripe.com/abc")).toBe(false);
    expect(respostaAceitaOLinkDaArea("00020101021226740014br.gov.bcb.pix2552")).toBe(false);
    expect(respostaAceitaOLinkDaArea(`Olha aqui: ${MARCA_DA_AREA}`)).toBe(false);
  });

  it("o anexo vira link pessoal pelo mesmo caminho da marca", async () => {
    const r = await linkDaAreaNoLugarDaMarca({
      corpo: `Recebi seu pagamento, obrigada!

${paragrafoDoLinkDaArea()}`,
      admin: bancoFalso(estado()),
      organizationId: ORG,
      contactId: ANA,
      tags: ["extra:corte-de-lacos"],
      origem: ORIGEM,
    });
    if (!("corpo" in r)) throw new Error(r.recusa);
    expect(r.corpo).not.toContain(MARCA_DA_AREA);
    expect(r.corpo).toMatch(/atendimento comigo fica no seu app.*me manda um oi por lá.*ativa o aviso.*https:\/\//);
  });

  it("o convite de quem comprou abre direto no chat; sem o pedido, o link segue para o Hoje", async () => {
    const base = { admin: bancoFalso(estado()), organizationId: ORG, contactId: ANA, tags: PAGOU, origem: ORIGEM };
    const noChat = await linkDaAreaNoLugarDaMarca({ ...base, corpo: paragrafoDoLinkDaArea(), paraConversa: true });
    if (!("corpo" in noChat)) throw new Error(noChat.recusa);
    const link = noChat.corpo.match(/https:\/\/\S+/)![0];
    expect(link).toMatch(/\/c\/magno\/entrar\/[A-Za-z0-9_-]{43}\?para=conversa$/);
    const semPedido = await linkDaAreaNoLugarDaMarca({ ...base, admin: bancoFalso(estado()), corpo: `Olha: ${MARCA_DA_AREA}` });
    if (!("corpo" in semPedido)) throw new Error(semPedido.recusa);
    expect(semPedido.corpo).not.toContain("?para=");
  });
});

describe("a marca vira o link no envio", () => {
  it("cria o convite agora, registra a origem 'conversa' e troca a marca pelo link pessoal", async () => {
    const e = estado();
    const r = await linkDaAreaNoLugarDaMarca({
      corpo: `Separei um cantinho só seu.\n\n${MARCA_DA_AREA}`,
      admin: bancoFalso(e),
      organizationId: ORG,
      contactId: ANA,
      tags: PAGOU,
      origem: `${ORIGEM}/`,
    });
    if (!("corpo" in r)) throw new Error(r.recusa);
    const link = r.corpo.split("\n\n")[1]!;
    expect(link.startsWith(`${ORIGEM}/c/magno/entrar/`)).toBe(true);
    expect(link.split("/").pop()).toMatch(FORMA_DO_TOKEN);
    expect(r.corpo).not.toContain(MARCA_DA_AREA);
    expect(e.convites).toHaveLength(1);
    expect(e.convites[0]).toMatchObject({ organization_id: ORG, contact_id: ANA, criado_por: null });
    // O banco guarda o hash, nunca o token do link.
    expect(JSON.stringify(e.convites[0])).not.toContain(link.split("/").pop()!);
    expect(e.eventos).toEqual([expect.objectContaining({ tipo: "convite_criado", ref: REF_DA_CONVERSA, contact_id: ANA })]);
  });

  it("sem a marca, nada é criado", async () => {
    const e = estado();
    const r = await linkDaAreaNoLugarDaMarca({ corpo: "Oi!", admin: bancoFalso(e), organizationId: ORG, contactId: ANA, tags: PAGOU, origem: ORIGEM });
    expect(r).toEqual({ corpo: "Oi!" });
    expect(e.convites).toHaveLength(0);
    expect(temMarcaDaArea("Oi!")).toBe(false);
  });

  it.each([
    ["quem não pagou", { tags: [] as string[] }, estado()],
    ["sem endereço público", { origem: "http://localhost:3000" }, estado()],
    ["área desligada", {}, estado({ settings: { area: { ativo: false } } })],
    ["convite que não grava", {}, estado({ falhaNoConvite: true })],
  ])("%s: recusa o envio, sem marca crua e sem evento", async (_nome, over, e) => {
    const r = await linkDaAreaNoLugarDaMarca({
      corpo: MARCA_DA_AREA,
      admin: bancoFalso(e),
      organizationId: ORG,
      contactId: ANA,
      tags: PAGOU,
      origem: ORIGEM,
      ...over,
    });
    expect("recusa" in r).toBe(true);
    if ("recusa" in r) expect(r.recusa).toContain("SEM a marca");
    expect(e.eventos).toHaveLength(0);
  });
});

describe("⭐ 14/12/2026: o link do app entra depois das travas e só conta quando sai", () => {
  // Medido: anexado antes das recusas de conteúdo, o link ia embora junto com o envio recusado — 57 convites em 7 dias
  // e nenhum link entregue desde 03/12. A cerca lê o turno: o anexo vem depois da última recusa de conteúdo.
  const fonte = readFileSync(join(process.cwd(), "lib/agent-engine/agent/inbound-turn.ts"), "utf8");
  it("o anexo do link vem depois da última recusa de conteúdo e antes da cadeia de envio", () => {
    const anexo = fonte.indexOf("link da área do cliente anexado à resposta");
    expect(anexo).toBeGreaterThan(fonte.indexOf("code: 'desconto_falso'"));
    expect(anexo).toBeLessThan(fonte.indexOf("let chain = await runBeforeSend(beforeSendArgs)"));
  });
  it("envio vetado ou que não saiu devolve o link para a próxima resposta", () => {
    expect(fonte).toContain("if (!OK_KINDS.has(outcome.kind)) devolverOsAnexos();");
    expect(fonte.match(/devolverOsAnexos\(\); return \{ ok: false/g)?.length).toBe(4);
  });
});

describe("⭐ 18/12/2026: o app para quem ainda não comprou", () => {
  it("esfriou ou despedida (o turno libera): convite sai onde a carta do dia está ligada, e só lá", async () => {
    expect(await podeReceberOLinkDaArea(bancoFalso(estado({ settings: COM_CARTA })), { organizationId: ORG, contactId: ANA, tags: [], semCompraLiberado: true })).toBe(true);
    expect(await podeReceberOLinkDaArea(bancoFalso(estado()), { organizationId: ORG, contactId: ANA, tags: [], semCompraLiberado: true })).toBe(false);
    expect(await podeReceberOLinkDaArea(bancoFalso(estado({ settings: COM_CARTA })), { organizationId: ORG, contactId: ANA, tags: [] })).toBe(false);
    const jaRecebeu = estado({
      settings: COM_CARTA,
      eventos: [{ organization_id: ORG, contact_id: ANA, tipo: "convite_criado", ref: REF_DA_CONVERSA, created_at: HA(3) }],
    });
    expect(await podeReceberOLinkDaArea(bancoFalso(jaRecebeu), { organizationId: ORG, contactId: ANA, tags: [], semCompraLiberado: true, agora: AGORA })).toBe(false);
  });

  it("esfriouSemPagar: cobrada há mais de 24 h", () => {
    const cobranca = (horas: number) => ({ direction: "outbound", body: "Pode pagar por aqui: https://buy.stripe.com/abc123", sent_at: HA(horas) });
    expect(esfriouSemPagar([cobranca(30)], AGORA)).toBe(true);
    expect(esfriouSemPagar([cobranca(5)], AGORA)).toBe(false);
    expect(esfriouSemPagar([{ direction: "outbound", body: "Oi, meu bem", sent_at: HA(40) }], AGORA)).toBe(false);
  });

  it("o convite no pico fala das cartas guardadas e dos sinais dele, sem pergunta e sem nada de cobrança", () => {
    const p = paragrafoDoLinkDaArea(true, true);
    expect(p).toMatch(/cartas que saíram pra você ficaram guardadas/);
    expect(p).toMatch(/sinais dele/);
    expect(p).toContain(MARCA_DA_AREA);
    expect(p).not.toContain("?");
    expect(respostaAceitaOLinkDaArea(p.replace(MARCA_DA_AREA, ""))).toBe(true);
    // Só para quem não comprou: quem comprou segue com o convite de sempre.
    expect(paragrafoDoLinkDaArea(false, true)).toBe(paragrafoDoLinkDaArea(false));
  });

  it("o convite de quem não comprou promete o que existe (carta e sinais) e cria o link", async () => {
    expect(paragrafoDoLinkDaArea(true)).toMatch(/carta de hoje/);
    expect(paragrafoDoLinkDaArea(true)).toMatch(/sinais dele/);
    expect(paragrafoDoLinkDaArea(true)).not.toContain("?");
    const e = estado({ settings: COM_CARTA });
    const r = await linkDaAreaNoLugarDaMarca({ corpo: paragrafoDoLinkDaArea(true), admin: bancoFalso(e), organizationId: ORG, contactId: ANA, tags: [], origem: ORIGEM, semCompraLiberado: true });
    expect("corpo" in r && r.corpo).toMatch(/\/entrar\//);
    const semCarta = await linkDaAreaNoLugarDaMarca({ corpo: MARCA_DA_AREA, admin: bancoFalso(estado()), organizationId: ORG, contactId: ANA, tags: [], origem: ORIGEM, semCompraLiberado: true });
    expect("recusa" in semCarta).toBe(true);
  });
});
