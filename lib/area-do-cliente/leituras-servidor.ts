/**
 * A MESA DE LEITURAS no servidor: o que a página mostra (`carregarMesa`) e o momento de revelar
 * (`revelarLeitura`). As rotas e a página só chamam daqui.
 *
 * Revelar é idempotente: as cartas são sorteadas UMA vez e gravadas antes de chamar a IA; se a IA falhar, a
 * pessoa vê as cartas e o aviso de que a leitura está sendo preparada, e a próxima chamada escreve sobre as
 * MESMAS cartas.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { llmEdgeConfigFromEnv } from "@/lib/agent-engine/edge/llm/credentials";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { idiomaDaAreaOuPortugues } from "@/lib/i18n/area-servidor";

import { diaNoFuso, enderecosDasCartas, versoesDasCartas } from "./dados";
import { semanaDaMeditacao } from "./meditacao";
import { registrarEvento } from "./eventos";
import { montarGrimorio, type CartaDoGrimorio } from "./grimorio";
import {
  LIMITE_POR_DIA_PADRAO,
  PAGAMENTO_GRATIS,
  MODALIDADES,
  NOME_DA_MODALIDADE,
  PRECO_DA_PRIMEIRA_PADRAO,
  PRECO_PADRAO,
  ehModalidade,
  lerCartas,
  precoDaLeitura,
  sortearCartas,
  type CartaDaLeitura,
  type ConfigDasLeituras,
  type Modalidade,
} from "./leituras";
import { escreverLeitura, type LeituraEscrita } from "./leituras-ia";

export type CartaNaTela = CartaDaLeitura & { foto: string | null };

export interface LeituraSalva {
  id: string;
  modalidade: Modalidade;
  pergunta: string;
  quando: string;
  paga: boolean;
  revelada: boolean;
  cartas: CartaNaTela[];
  leitura: LeituraEscrita | null;
}

export interface MesaDaArea {
  modalidades: Array<{ id: Modalidade; nome: string; precoCents: number; primeira: boolean }>;
  restamHoje: number;
  /** A pergunta grátis desta semana ainda está livre (e a empresa a oferece). */
  gratisDaSemana: boolean;
  leituras: LeituraSalva[];
}

type Linha = {
  id: string;
  modalidade: string;
  pergunta: string;
  pago_at: string | null;
  cartas: unknown;
  texto: string | null;
  created_at: string;
};

/** A config com os padrões preenchidos. */
export function configDasLeituras(bruto: Partial<ConfigDasLeituras> | undefined): ConfigDasLeituras {
  return {
    ativo: bruto?.ativo ?? false,
    preco_primeira_cents: bruto?.preco_primeira_cents ?? PRECO_DA_PRIMEIRA_PADRAO,
    preco_cents: bruto?.preco_cents ?? PRECO_PADRAO,
    limite_por_dia: bruto?.limite_por_dia ?? LIMITE_POR_DIA_PADRAO,
    gratis_semanal: bruto?.gratis_semanal ?? false,
  };
}

/** O texto gravado (JSON da leitura); `null` se ainda não há ou se não serve. */
export function lerTextoGravado(texto: string | null): LeituraEscrita | null {
  if (!texto) return null;
  try {
    const j = JSON.parse(texto) as LeituraEscrita;
    return Array.isArray(j.cartas) && typeof j.sintese === "string" && typeof j.passo === "string" ? j : null;
  } catch {
    return null;
  }
}

/**
 * As fotos das cartas pelo endereço guardável (`enderecoDaCarta`). `caminho` é o público da área
 * (`caminhoPublicoDaArea`); `versoes`, a listagem do baralho (`versoesDasCartas`), feita uma vez por página.
 */
function comFotos(caminho: string, versoes: ReadonlyMap<number, string>, modalidade: Modalidade, cartas: CartaDaLeitura[]): CartaNaTela[] {
  if (modalidade !== "tarot") return cartas.map((c) => ({ ...c, foto: null }));
  const fotos = enderecosDasCartas(caminho, versoes, cartas.map((c) => c.id));
  return cartas.map((c) => ({ ...c, foto: fotos[c.id] ?? null }));
}

/** Quantas leituras a pessoa já pagou HOJE, no fuso da empresa. */
export async function pagasHoje(admin: SupabaseClient, org: { id: string; fuso: string }, contactId: string): Promise<number> {
  const desde = new Date(Date.now() - 36 * 3_600_000).toISOString();
  const { data } = await admin
    .from("area_leituras")
    .select("pago_at")
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .not("pago_at", "is", null)
    .gte("pago_at", desde)
    .limit(50);
  const hoje = diaNoFuso(new Date().toISOString(), org.fuso);
  return ((data ?? []) as Array<{ pago_at: string }>).filter((l) => diaNoFuso(l.pago_at, org.fuso) === hoje).length;
}

/** Já pagou alguma leitura nesta modalidade? (decide se esta é a primeira, pelo preço de entrada) */
export async function jaPagouNaModalidade(
  admin: SupabaseClient,
  orgId: string,
  contactId: string,
  modalidade: Modalidade,
): Promise<boolean> {
  const { count } = await admin
    .from("area_leituras")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("modalidade", modalidade)
    .not("pago_at", "is", null)
    // A pergunta grátis não conta como "já pagou": a primeira paga continua com o preço de entrada.
    .or(`pagamento.is.null,pagamento.neq.${PAGAMENTO_GRATIS}`);
  return (count ?? 0) > 0;
}

/**
 * A pergunta grátis desta semana ainda está livre? A semana vai de segunda a domingo no fuso da empresa
 * (`semanaDaMeditacao`). Lê só os últimos 8 dias: basta para cobrir a semana corrente.
 */
export async function gratisDaSemanaLivre(admin: SupabaseClient, org: { id: string; fuso: string }, contactId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("area_leituras")
    .select("pago_at")
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .eq("pagamento", PAGAMENTO_GRATIS)
    .gte("pago_at", new Date(Date.now() - 8 * 86_400_000).toISOString())
    .limit(5);
  if (error) throw new Error(error.message);
  const estaSemana = semanaDaMeditacao(diaNoFuso(new Date().toISOString(), org.fuso));
  return !((data ?? []) as Array<{ pago_at: string }>).some((l) => semanaDaMeditacao(diaNoFuso(l.pago_at, org.fuso)) === estaSemana);
}

/** Uma carta do Grimório já com a foto (só o Tarot tem foto por carta). */
export type CartaDoGrimorioNaTela = CartaDoGrimorio & { foto: string | null };

/**
 * O Grimório (`grimorio.ts`): todas as leituras PAGAS e reveladas dela, não só as 12 que a Mesa lista. Teto de 300
 * leituras para a página não pesar; as fotos só das cartas que aparecem.
 */
export async function carregarGrimorio(
  admin: SupabaseClient,
  org: { id: string; caminho: string },
  contactId: string,
): Promise<CartaDoGrimorioNaTela[]> {
  const { data } = await admin
    .from("area_leituras")
    .select("modalidade, pergunta, cartas, created_at")
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .not("pago_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(300);
  const leituras = ((data ?? []) as Array<Pick<Linha, "modalidade" | "pergunta" | "cartas" | "created_at">>)
    .filter((l) => ehModalidade(l.modalidade))
    .map((l) => ({ modalidade: l.modalidade as Modalidade, pergunta: l.pergunta, quando: l.created_at, cartas: lerCartas(l.cartas) }))
    .filter((l) => l.cartas.length > 0);
  const cartas = montarGrimorio(leituras);
  const tarot = cartas.filter((c) => c.modalidade === "tarot").map((c) => c.id);
  const fotos = tarot.length ? enderecosDasCartas(org.caminho, await versoesDasCartas(admin, org.id), tarot) : {};
  return cartas.map((c) => ({ ...c, foto: c.modalidade === "tarot" ? (fotos[c.id] ?? null) : null }));
}

export async function carregarMesa(
  admin: SupabaseClient,
  org: { id: string; fuso: string; caminho: string },
  contactId: string,
  cfg: ConfigDasLeituras,
  /** Quem está com o Plano da Semana em dia tem a pergunta da semana mesmo com a pergunta grátis desligada. */
  doPlano = false,
): Promise<MesaDaArea> {
  const { data } = await admin
    .from("area_leituras")
    .select("id, modalidade, pergunta, pago_at, pagamento, cartas, texto, created_at")
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .order("created_at", { ascending: false })
    .limit(30);
  const linhas = ((data ?? []) as Array<Linha & { pagamento?: string | null }>).filter((l) => ehModalidade(l.modalidade));
  const pagasPorModalidade = new Set(linhas.filter((l) => l.pago_at && l.pagamento !== PAGAMENTO_GRATIS).map((l) => l.modalidade));
  const gratisDaSemana = cfg.gratis_semanal || doPlano ? await gratisDaSemanaLivre(admin, org, contactId) : false;
  const hoje = diaNoFuso(new Date().toISOString(), org.fuso);
  const pagasNoDia = linhas.filter((l) => l.pago_at && diaNoFuso(l.pago_at, org.fuso) === hoje).length;

  // Só as pagas aparecem: o pedido abandonado no Pix não é leitura dela.
  const pagas = linhas.filter((l) => l.pago_at).slice(0, 12);
  const versoes = pagas.some((l) => l.modalidade === "tarot") ? await versoesDasCartas(admin, org.id) : new Map<number, string>();
  const leituras = pagas.map((l): LeituraSalva => {
    const modalidade = l.modalidade as Modalidade;
    const cartas = lerCartas(l.cartas);
    return {
      id: l.id,
      modalidade,
      pergunta: l.pergunta,
      quando: l.created_at,
      paga: true,
      revelada: cartas.length > 0,
      cartas: comFotos(org.caminho, versoes, modalidade, cartas),
      leitura: lerTextoGravado(l.texto),
    };
  });

  return {
    modalidades: MODALIDADES.map((id) => {
      const primeira = !pagasPorModalidade.has(id);
      return { id, nome: NOME_DA_MODALIDADE[id], precoCents: precoDaLeitura(cfg, !primeira), primeira };
    }),
    restamHoje: Math.max(0, cfg.limite_por_dia - pagasNoDia),
    gratisDaSemana,
    leituras,
  };
}

export type ResultadoDaRevelacao =
  | { ok: true; cartas: CartaNaTela[]; leitura: LeituraEscrita | null }
  | { ok: false; motivo: "nao_encontrada" | "nao_paga" };

export async function revelarLeitura(
  admin: SupabaseClient,
  org: { id: string; nome: string; titulo: string; caminho: string },
  contactId: string,
  leituraId: string,
  primeiroNome: string,
): Promise<ResultadoDaRevelacao> {
  const { data } = await admin
    .from("area_leituras")
    .select("id, modalidade, pergunta, pago_at, cartas, texto, created_at")
    .eq("id", leituraId)
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .maybeSingle();
  const l = data as Linha | null;
  if (!l || !ehModalidade(l.modalidade)) return { ok: false, motivo: "nao_encontrada" };
  if (!l.pago_at) return { ok: false, motivo: "nao_paga" };
  const modalidade = l.modalidade;

  let cartas = lerCartas(l.cartas);
  if (cartas.length === 0) {
    const sorteadas = sortearCartas(modalidade);
    // Grava antes da IA e só se ainda não houver: duas abas revelando ao mesmo tempo ficam com as mesmas cartas.
    await admin
      .from("area_leituras")
      .update({ cartas: sorteadas, revelada_at: new Date().toISOString() })
      .eq("id", l.id)
      .is("cartas", null);
    const { data: relida } = await admin.from("area_leituras").select("cartas").eq("id", l.id).maybeSingle();
    cartas = lerCartas((relida as { cartas: unknown } | null)?.cartas);
    if (cartas.length === 0) cartas = sorteadas;
    await registrarEvento(admin, { organizationId: org.id, contactId, tipo: "leitura_revelada", props: { modalidade } });
  }

  let leitura = lerTextoGravado(l.texto);
  if (!leitura) {
    try {
      const escrita = await escreverLeitura(getRequestPool(), llmEdgeConfigFromEnv(env), {
        organizationId: org.id,
        contactId,
        empresa: org.titulo || org.nome,
        modalidade,
        pergunta: l.pergunta,
        cartas,
        primeiroNome,
        idioma: await idiomaDaAreaOuPortugues(),
      });
      if (escrita) {
        leitura = escrita.leitura;
        await admin
          .from("area_leituras")
          .update({ texto: JSON.stringify(escrita.leitura), modelo: escrita.modelo })
          .eq("id", l.id)
          .is("texto", null);
      }
    } catch (err) {
      logger.error("[area.leitura] leitura não escrita", {
        organization_id: org.id,
        motivo: (err instanceof Error ? err.message : String(err)).slice(0, 200),
      });
    }
  }
  const versoes = modalidade === "tarot" ? await versoesDasCartas(admin, org.id) : new Map<number, string>();
  return { ok: true, cartas: comFotos(org.caminho, versoes, modalidade, cartas), leitura };
}
