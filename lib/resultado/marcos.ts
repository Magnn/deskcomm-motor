/**
 * MARCOS DA CONVERSA — reconhecer, por REGRA, que uma oferta foi apresentada ou
 * que uma objeção apareceu, e gravar o fato (`conversation_milestones`, 0913).
 *
 * As regras são as que o motor JÁ usa para decidir na hora do envio, e não uma
 * segunda definição: o preço dito (`PRECO_DITO`) e a reclamação de valor
 * (`RECLAMACAO_DE_VALOR`) vêm de `lib/preco/estado-da-negociacao.ts`. O que
 * muda é que agora o reconhecimento vira um registro, em vez de ser esquecido.
 *
 *   mensagem que SAIU  + preço dito ou link de pagamento → `oferta_apresentada`
 *   mensagem que CHEGOU + reclamação de valor            → `objecao` (preço)
 *   mensagem que CHEGOU + frase cadastrada na aba Objeções → `objecao` (a frase)
 *
 * Quem classifica é uma rotina periódica, e não cada caminho de envio: agente,
 * fluxo e atendente escrevem por portas diferentes, e pendurar a regra em cada
 * uma seria esquecer a próxima. A rotina anda por um cursor
 * (`watchdog_cursors`), então também preenche o histórico de antes dela existir,
 * e passar duas vezes pela mesma mensagem não duplica nada (índice único).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerObjecoes } from "@/lib/objecoes/tipos";
import { PRECO_DITO, RECLAMACAO_DE_VALOR } from "@/lib/preco/estado-da-negociacao";

export type TipoDeMarco = "oferta_apresentada" | "objecao";

export interface Marco {
  tipo: TipoDeMarco;
  categoria: string | null;
}

export const CATEGORIA_PRECO = "preco";
export const CATEGORIA_LINK = "link_de_pagamento";

/** Links de pagamento conhecidos — mandar um é apresentar a oferta, mesmo sem dizer o preço. */
// Medido em 13/10/2026: quando a cobrança passou a sair só pelo provedor (link da Stripe e Pix copia e cola), nada
// disso casava aqui, e o início de checkout deixou de ser reportado à plataforma de anúncio — 45 pessoas cobradas em
// 16 horas, nenhum evento. O Pix copia e cola é reconhecido pelo domínio do arranjo, que todo código traz.
export const LINK_DE_PAGAMENTO = /pay\.cakto\.com\.br|mpago\.la|pag\.ae|(?:buy|checkout)\.stripe\.com|br\.gov\.bcb\.pix|\/checkout(?:[/?#]|\b)/i;

/**
 * A mensagem que SAIU leva a chave Pix da própria empresa? Medido em 10/12/2026: desde 03/12 a cobrança sai pela chave
 * (link só se ela pedir), e o início de checkout reportado à plataforma caiu de ~27 para ~2 por dia, com ~30 pessoas
 * por dia recebendo a chave. Telefone e documento são comparados pelos dígitos (a chave de celular vale escrita com ou
 * sem +55, com ou sem máscara); e-mail e chave aleatória, pelo texto. Pura.
 */
export function levaAChavePix(corpo: string | null | undefined, chaves: readonly string[]): boolean {
  const texto = (corpo ?? "").toLowerCase();
  if (texto === "" || chaves.length === 0) return false;
  const numeros = (texto.match(/\+?\d[\d\s().-]{9,}\d/g) ?? []).map((n) => n.replace(/\D/g, ""));
  return chaves.some((crua) => {
    const chave = crua.trim().toLowerCase();
    // E-mail e chave aleatória: pelo texto.
    if (/[a-z@]/.test(chave)) return chave.length >= 5 && texto.includes(chave);
    const digitos = chave.replace(/\D/g, "");
    if (digitos.length < 11 || digitos.length > 14) return false;
    // Telefone com 55 (12–13 dígitos, com ou sem +): basta o número sem o país; CPF (11) e CNPJ (14) inteiros.
    const alvo = (digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55") ? digitos.slice(2) : digitos;
    return numeros.some((n) => n.endsWith(alvo));
  });
}

/** As chaves Pix cadastradas nos agentes da organização (aba Preço). Falha de leitura = nenhuma: o passo é sinal, não cobrança. */
async function chavesDaOrganizacao(db: SupabaseClient, organizationId: string): Promise<string[]> {
  const { data, error } = await db
    .from("ai_agents")
    .select("config")
    .eq("organization_id", organizationId)
    .is("archived_at", null);
  if (error) return [];
  const chaves = new Set<string>();
  for (const a of (data ?? []) as { config: { pricing?: { pix_key?: { key?: unknown } } } | null }[]) {
    const k = a.config?.pricing?.pix_key?.key;
    if (typeof k === "string" && k.trim() !== "") chaves.add(k.trim());
  }
  return [...chaves];
}

/** Sem acento, sem pontuação, minúsculo, um espaço só — para a frase cadastrada casar com o jeito de digitar. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Frase curta demais casaria com qualquer coisa ("não", "ok"). */
const MINIMO_DA_FRASE = 6;

/** Os marcos de UMA mensagem. Puro. */
export function marcosDaMensagem(
  msg: { direction: string; body: string | null | undefined },
  frasesDeObjecao: readonly string[],
): Marco[] {
  const corpo = (msg.body ?? "").trim();
  if (corpo === "") return [];

  if (msg.direction === "outbound") {
    if (PRECO_DITO.test(corpo)) return [{ tipo: "oferta_apresentada", categoria: CATEGORIA_PRECO }];
    if (LINK_DE_PAGAMENTO.test(corpo)) return [{ tipo: "oferta_apresentada", categoria: CATEGORIA_LINK }];
    return [];
  }

  if (msg.direction !== "inbound") return [];
  if (RECLAMACAO_DE_VALOR.test(corpo)) return [{ tipo: "objecao", categoria: CATEGORIA_PRECO }];
  const dito = normalizar(corpo);
  for (const frase of frasesDeObjecao) {
    const n = normalizar(frase);
    if (n.length >= MINIMO_DA_FRASE && dito.includes(n)) return [{ tipo: "objecao", categoria: frase.slice(0, 120) }];
  }
  return [];
}

// ── A rotina ────────────────────────────────────────────────────────────────

export const CONSUMIDOR = "marcos_da_conversa";
const LOTE = 500;
const ID_ZERO = "00000000-0000-0000-0000-000000000000";

interface MensagemLida {
  id: string;
  organization_id: string;
  conversation_id: string | null;
  contact_id: string | null;
  direction: string;
  body: string | null;
  created_at: string;
  sent_at: string | null;
}

/** As frases de objeção dos agentes PUBLICADOS da organização. */
async function frasesDaOrganizacao(db: SupabaseClient, organizationId: string): Promise<string[]> {
  // A configuração do agente (onde mora a aba Objeções) fica em `ai_agents.config`
  // — a MESMA coluna que o motor lê no turno (`agent-config.ts`, `a.config`). A
  // versão publicada não tem coluna de configuração.
  const { data, error } = await db
    .from("ai_agents")
    .select("config, published_version_id")
    .eq("organization_id", organizationId)
    .is("archived_at", null);
  if (error) throw new Error(`marcos: leitura dos agentes falhou: ${error.message}`);
  const frases = new Set<string>();
  for (const a of (data ?? []) as { config: unknown; published_version_id: string | null }[]) {
    // Só agente PUBLICADO: rascunho não atende ninguém.
    if (!a.published_version_id) continue;
    for (const o of lerObjecoes(a.config)?.objecoes ?? []) frases.add(o.quando);
  }
  return [...frases];
}

export interface ResultadoDaRodada {
  lidas: number;
  marcos: number;
  /** Ainda há mensagens depois deste lote — a próxima rodada continua. */
  haMais: boolean;
  /**
   * Os links de pagamento que SAÍRAM neste lote. Quem roda a rotina decide o que fazer com eles
   * (reportar o passo à plataforma de anúncio); este módulo só reconhece e grava o marco.
   */
  linksDePagamento: LinkDePagamentoEnviado[];
}

export interface LinkDePagamentoEnviado {
  organizationId: string;
  contactId: string;
  em: string;
}

/**
 * Uma rodada: lê o próximo lote de mensagens depois do cursor, grava os marcos
 * e avança o cursor. O cursor só anda DEPOIS da gravação: se ela falhar, a
 * próxima rodada refaz o mesmo lote (e o índice único absorve o que já entrou).
 */
export async function classificarNovasMensagens(db: SupabaseClient): Promise<ResultadoDaRodada> {
  const { data: cursorLido, error: erroCursor } = await db
    .from("watchdog_cursors")
    .select("last_created_at, last_event_id")
    .eq("consumer", CONSUMIDOR)
    .maybeSingle();
  if (erroCursor) throw new Error(`marcos: leitura do cursor falhou: ${erroCursor.message}`);
  const cursor = (cursorLido as { last_created_at: string; last_event_id: string } | null) ?? {
    last_created_at: new Date(0).toISOString(),
    last_event_id: ID_ZERO,
  };

  // Lote por data; o id desempata mensagens do mesmo instante que já foram lidas.
  const { data, error } = await db
    .from("messages")
    .select("id, organization_id, conversation_id, contact_id, direction, body, created_at, sent_at")
    .gte("created_at", cursor.last_created_at)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(LOTE + 1);
  if (error) throw new Error(`marcos: leitura das mensagens falhou: ${error.message}`);

  const todas = ((data ?? []) as MensagemLida[]).filter(
    (m) => m.created_at > cursor.last_created_at || m.id > cursor.last_event_id,
  );
  const lote = todas.slice(0, LOTE);
  if (lote.length === 0) return { lidas: 0, marcos: 0, haMais: false, linksDePagamento: [] };

  const frasesPorOrg = new Map<string, string[]>();
  const chavesPorOrg = new Map<string, string[]>();
  const linhas: Record<string, unknown>[] = [];
  const linksDePagamento: LinkDePagamentoEnviado[] = [];
  for (const m of lote) {
    if (!m.conversation_id) continue;
    let frases = frasesPorOrg.get(m.organization_id);
    if (!frases) {
      frases = m.direction === "inbound" ? await frasesDaOrganizacao(db, m.organization_id) : [];
      if (m.direction === "inbound") frasesPorOrg.set(m.organization_id, frases);
    }
    // O link é lido direto do corpo, e não da categoria do marco: quando a mesma mensagem diz o
    // preço E traz o link, o marco sai como "preço" — e o link foi enviado do mesmo jeito.
    let chaves: string[] = [];
    if (m.direction === "outbound" && m.contact_id && !LINK_DE_PAGAMENTO.test(m.body ?? "")) {
      chaves = chavesPorOrg.get(m.organization_id) ?? (await chavesDaOrganizacao(db, m.organization_id));
      chavesPorOrg.set(m.organization_id, chaves);
    }
    // A chave Pix da empresa enviada é o mesmo passo do link: a pessoa recebeu por onde pagar.
    if (m.direction === "outbound" && m.contact_id && (LINK_DE_PAGAMENTO.test(m.body ?? "") || levaAChavePix(m.body, chaves))) {
      linksDePagamento.push({ organizationId: m.organization_id, contactId: m.contact_id, em: m.sent_at ?? m.created_at });
    }
    for (const marco of marcosDaMensagem(m, frases)) {
      linhas.push({
        organization_id: m.organization_id,
        conversation_id: m.conversation_id,
        contact_id: m.contact_id,
        message_id: m.id,
        kind: marco.tipo,
        category: marco.categoria,
        source: "regra",
        occurred_at: m.sent_at ?? m.created_at,
      });
    }
  }

  if (linhas.length > 0) {
    const { error: erroGravacao } = await db
      .from("conversation_milestones")
      .upsert(linhas, { onConflict: "message_id,kind", ignoreDuplicates: true });
    if (erroGravacao) throw new Error(`marcos: gravação falhou: ${erroGravacao.message}`);
  }

  const ultima = lote[lote.length - 1]!;
  const { error: erroAvanco } = await db.from("watchdog_cursors").upsert(
    { consumer: CONSUMIDOR, last_created_at: ultima.created_at, last_event_id: ultima.id, updated_at: new Date().toISOString() },
    { onConflict: "consumer" },
  );
  if (erroAvanco) throw new Error(`marcos: cursor não avançou: ${erroAvanco.message}`);

  return { lidas: lote.length, marcos: linhas.length, haMais: todas.length > LOTE, linksDePagamento };
}
