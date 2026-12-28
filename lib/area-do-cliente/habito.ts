/**
 * O HÁBITO na área do cliente (estudo do app, 22/12/2026): ela volta? a volta tem sentido? compra de novo?
 * Três números com janela própria, que não mudam com o período escolhido no painel:
 *
 * - **Dias com visita** nos últimos `DIAS_DO_HABITO` dias, por pessoa, no relógio da empresa. Conta o dia em que ela
 *   esteve na área: abriu a página, fez algo ou escreveu (chat do app ou "Fale com a gente"). Só a visita registrada
 *   não basta, porque o app pode ficar aberto no celular por dias sem uma visita nova.
 * - **Visitas sem nenhuma ação**, em dias-pessoa: ela esteve lá e só olhou.
 * - **Recompra em `DIAS_DA_RECOMPRA` dias**: de quem comprou entre 60 e 30 dias atrás, quantas compraram de novo em
 *   outro dia, até 30 dias depois da primeira compra dessa janela. A regra está em `itemDaCompra` e no laço da recompra.
 *
 * O efeito do app na recompra NÃO sai daqui: quem compra recebe a entrega no app, então recompra e uso do app andam
 * juntos mesmo que o app não cause nada. Só um grupo de controle responde isso.
 *
 * A regra é pura (`calcularHabito`) e testada; `lerHabito` só busca as linhas.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { slugDoProduto } from "@/lib/preco/pos-venda";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";

import { diaNoFuso } from "./dados";
import { ORIGEM_DA_AREA } from "./marcas";
import { todas } from "./metricas";
import type { TipoDeEventoDaArea } from "./vocabulario";

export const DIAS_DO_HABITO = 28;
export const DIAS_DA_RECOMPRA = 30;
export const FAIXAS_DE_DIAS = ["1", "2-3", "4-7", "8-14", "15+"] as const;
export type FaixaDeDias = (typeof FAIXAS_DE_DIAS)[number];

/**
 * Não dizem que ela esteve na área: o convite da equipe, as confirmações de pagamento (chegam depois, pelo provedor;
 * o clique de pagar dela é `*_checkout`) e o presente usado por quem o ganhou.
 */
export const EVENTOS_DE_FORA: ReadonlySet<string> = new Set<TipoDeEventoDaArea>([
  "convite_criado",
  "presente_usado",
  "circulo_ativado",
  "plano_ativado",
  "presente_pago",
  "ano_pessoal_pago",
  "leitura_paga",
  "creditos_pagos",
  "simpatia_paga",
  "contribuicao_paga",
  "sinastria_paga",
  "quiz_pago",
  "mao_paga",
  "sonho_pago",
  "mapa_pago",
]);

/**
 * Ela esteve lá, mas não fez nada: entrou, abriu, saiu, ou a tela registrou sozinha o que mostrou (`servico_visto`
 * vem de um IntersectionObserver; `app_oferecido`, de o convite do app aparecer). Evento novo conta como ação: se a
 * tela o registrar sozinha, ele entra aqui.
 */
export const EVENTOS_SEM_ACAO: ReadonlySet<string> = new Set<TipoDeEventoDaArea>(["entrou", "visitou", "saiu", "servico_visto", "app_oferecido"]);

export interface EventoDoHabito {
  contact_id: string;
  tipo: string;
  created_at: string;
}

/** Uma mensagem que ela escreveu na área. */
export interface MensagemDela {
  contact_id: string;
  created_at: string;
}

export interface CompraDoHabito {
  contact_id: string;
  occurred_at: string;
  produto: string | null;
  extra: string | null;
}

export interface Habito {
  diasComVisita: { pessoas: number; faixas: Array<{ faixa: FaixaDeDias; pessoas: number }> };
  visitasSemAcao: { dias: number; semAcao: number };
  /** `incertas`: não recompraram pela regra, mas pagaram depois algo sem nome que pode ter sido recompra. */
  recompra: { base: number; recompraram: number; incertas: number };
}

type Item = { tipo: "avulso" | "trabalho"; chave: string } | { tipo: "restante" } | { tipo: "sem_nome" };

/** Nomes que não dizem o que foi comprado: o Pix pela chave e o "trabalho espiritual" genérico. */
const SEM_NOME = new Set(["", "pix-pela-chave", "trabalho-espiritual"]);

/**
 * O que foi comprado. Avulso (`extra`: pergunta, sinastria, créditos…) é compra inteira a cada cobrança. O restante de
 * um trabalho não é compra nova. Sem `extra`, vale o nome do produto sem os enfeites do registro ("(ver o que
 * liberar)", "trabalho espiritual:", "2×").
 */
export function itemDaCompra(c: Pick<CompraDoHabito, "produto" | "extra">): Item {
  const extra = c.extra?.trim();
  if (extra) return extra === "restante" ? { tipo: "restante" } : { tipo: "avulso", chave: slugDoProduto(extra) };
  const nome = (c.produto ?? "")
    .replace(/\(ver o que liberar\)/gi, "")
    .replace(/^\s*trabalho espiritual\s*:/i, "")
    .replace(/^\s*\d+\s*×\s*/, "");
  const chave = slugDoProduto(nome);
  return SEM_NOME.has(chave) ? { tipo: "sem_nome" } : { tipo: "trabalho", chave };
}

const DIA_MS = 86_400_000;

function faixaDe(dias: number): FaixaDeDias {
  if (dias <= 1) return "1";
  if (dias <= 3) return "2-3";
  if (dias <= 7) return "4-7";
  if (dias <= 14) return "8-14";
  return "15+";
}

export function calcularHabito(p: {
  eventos: readonly EventoDoHabito[];
  mensagens: readonly MensagemDela[];
  compras: readonly CompraDoHabito[];
  agora: Date;
  /** O dia (AAAA-MM-DD) de um instante no relógio da empresa. */
  diaDe: (iso: string) => string;
}): Habito {
  const desde = p.agora.getTime() - DIAS_DO_HABITO * DIA_MS;
  const naJanela = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= desde && t <= p.agora.getTime();
  };
  const diasDeVisita = new Map<string, Set<string>>();
  const diasDeAcao = new Map<string, Set<string>>();
  const marcar = (mapa: Map<string, Set<string>>, quem: string, iso: string) => {
    const dias = mapa.get(quem) ?? new Set<string>();
    dias.add(p.diaDe(iso));
    mapa.set(quem, dias);
  };
  for (const e of p.eventos) {
    if (!naJanela(e.created_at) || EVENTOS_DE_FORA.has(e.tipo)) continue;
    marcar(diasDeVisita, e.contact_id, e.created_at);
    if (!EVENTOS_SEM_ACAO.has(e.tipo)) marcar(diasDeAcao, e.contact_id, e.created_at);
  }
  for (const m of p.mensagens) {
    if (!naJanela(m.created_at)) continue;
    marcar(diasDeVisita, m.contact_id, m.created_at);
    marcar(diasDeAcao, m.contact_id, m.created_at);
  }

  const porFaixa = new Map<FaixaDeDias, number>();
  let dias = 0;
  let semAcao = 0;
  for (const [quem, visitas] of diasDeVisita) {
    const faixa = faixaDe(visitas.size);
    porFaixa.set(faixa, (porFaixa.get(faixa) ?? 0) + 1);
    const acoes = diasDeAcao.get(quem);
    for (const d of visitas) {
      dias += 1;
      if (!acoes?.has(d)) semAcao += 1;
    }
  }

  // Recompra. A base: quem tem compra entre 60 e 30 dias atrás; vale a primeira compra dela nessa janela.
  const fimDaBase = p.agora.getTime() - DIAS_DA_RECOMPRA * DIA_MS;
  const inicioDaBase = fimDaBase - DIAS_DA_RECOMPRA * DIA_MS;
  const porPessoa = new Map<string, Array<{ t: number; dia: string; item: Item }>>();
  for (const c of p.compras) {
    const t = new Date(c.occurred_at).getTime();
    if (Number.isNaN(t)) continue;
    const lista = porPessoa.get(c.contact_id) ?? [];
    lista.push({ t, dia: p.diaDe(c.occurred_at), item: itemDaCompra(c) });
    porPessoa.set(c.contact_id, lista);
  }
  let base = 0;
  let recompraram = 0;
  let incertas = 0;
  for (const lista of porPessoa.values()) {
    const ordem = lista.sort((a, b) => a.t - b.t);
    const primeira = ordem.find((c) => c.t >= inicioDaBase && c.t < fimDaBase);
    if (!primeira) continue;
    base += 1;
    // O primeiro dia é uma compra só, mesmo em várias cobranças.
    const doPrimeiroDia = ordem.filter((c) => c.dia === primeira.dia);
    const trabalhosDoPrimeiroDia = new Set(doPrimeiroDia.flatMap((c) => (c.item.tipo === "trabalho" ? [c.item.chave] : [])));
    const primeiroDiaSemNome = doPrimeiroDia.some((c) => c.item.tipo === "sem_nome");
    let recomprou = false;
    let incerta = false;
    for (const c of ordem) {
      if (c.t <= primeira.t || c.t > primeira.t + DIAS_DA_RECOMPRA * DIA_MS || c.dia === primeira.dia) continue;
      if (c.item.tipo === "avulso") recomprou = true;
      else if (c.item.tipo === "sem_nome") incerta = true;
      else if (c.item.tipo === "trabalho" && !trabalhosDoPrimeiroDia.has(c.item.chave)) {
        // Trabalho com outro nome é compra nova, a não ser que o primeiro dia tenha entrada sem nome: aí pode ser o restante dela.
        if (primeiroDiaSemNome) incerta = true;
        else recomprou = true;
      }
      // O mesmo trabalho em outro dia é parcela ou restante dele, e o restante marcado também não é compra nova.
    }
    if (recomprou) recompraram += 1;
    else if (incerta) incertas += 1;
  }

  return {
    diasComVisita: { pessoas: diasDeVisita.size, faixas: FAIXAS_DE_DIAS.map((faixa) => ({ faixa, pessoas: porFaixa.get(faixa) ?? 0 })) },
    visitasSemAcao: { dias, semAcao },
    recompra: { base, recompraram, incertas },
  };
}

/**
 * Busca as linhas do hábito. `admin` só lê as mensagens do chat do app: a RLS de `messages` segue quem pode ver cada
 * conversa (atribuição), e aqui só se contam dias, sem ler texto. O número tem de ser o mesmo para toda a equipe.
 */
export async function lerHabito(
  db: SupabaseClient,
  admin: SupabaseClient,
  orgId: string,
  agora = new Date(),
): Promise<Habito & { truncado: boolean }> {
  const desdeHabito = new Date(agora.getTime() - DIAS_DO_HABITO * DIA_MS).toISOString();
  const desdeCompras = new Date(agora.getTime() - 2 * DIAS_DA_RECOMPRA * DIA_MS).toISOString();
  const [fuso, eventos, chat, faleConosco, compras] = await Promise.all([
    lerFusoDaOrganizacao(db, orgId),
    todas<EventoDoHabito>((de, ate) =>
      db
        .from("area_eventos")
        .select("contact_id, tipo, created_at")
        .eq("organization_id", orgId)
        .gte("created_at", desdeHabito)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(de, ate),
    ),
    // shortcut: varre as mensagens recebidas da organização no período (não há índice por metadata.origem); ~100 ms com
    // 660 mil mensagens. Com milhões, filtrar pelos contatos que visitaram ou criar o índice.
    todas<MensagemDela>((de, ate) =>
      admin
        .from("messages")
        .select("contact_id, created_at")
        .eq("organization_id", orgId)
        .eq("direction", "inbound")
        .eq("metadata->>origem", ORIGEM_DA_AREA)
        .not("contact_id", "is", null)
        .gte("created_at", desdeHabito)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(de, ate),
    ),
    todas<MensagemDela>((de, ate) =>
      db
        .from("area_mensagens")
        .select("contact_id, created_at")
        .eq("organization_id", orgId)
        .eq("autor", "cliente")
        .gte("created_at", desdeHabito)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(de, ate),
    ),
    todas<{ contact_id: string; occurred_at: string; metadata: Record<string, unknown> | null }>((de, ate) =>
      db
        .from("revenue_ledger")
        .select("contact_id, occurred_at, metadata")
        .eq("organization_id", orgId)
        .eq("event_type", "charge")
        .not("contact_id", "is", null)
        .gte("occurred_at", desdeCompras)
        .order("occurred_at", { ascending: true })
        .order("id", { ascending: true })
        .range(de, ate),
    ),
  ]);
  const texto = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    ...calcularHabito({
      eventos: eventos.linhas,
      mensagens: [...chat.linhas, ...faleConosco.linhas],
      compras: compras.linhas.map((c) => ({
        contact_id: c.contact_id,
        occurred_at: c.occurred_at,
        produto: texto(c.metadata?.produto),
        extra: texto(c.metadata?.extra),
      })),
      agora,
      diaDe: (iso) => diaNoFuso(iso, fuso),
    }),
    truncado: eventos.truncado || chat.truncado || faleConosco.truncado || compras.truncado,
  };
}
