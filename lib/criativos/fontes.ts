/**
 * AS DUAS FONTES QUE NENHUM GERADOR DE FORA TEM: o que os clientes desta empresa dizem nas conversas, e quais
 * anúncios trouxeram dinheiro de verdade (não clique).
 *
 * - Voz do cliente: falas de quem COMPROU e de quem conversou e NÃO comprou, separadas. As de quem comprou dizem o que
 *   faz pagar; as de quem não comprou dizem o que trava. Só texto escrito pela pessoa (ou transcrito do áudio).
 * - Vencedores: a receita por anúncio sai de `contacts.source_metadata` (ad_id, título e texto do anúncio que trouxe o
 *   contato, gravados na entrada) somada ao `revenue_ledger` do período. É a mesma atribuição da tela Resultado por
 *   anúncio; o texto do anúncio vem junto, então o gerador lê a copy que VENDEU.
 *
 * As funções puras (`limparFala`, `rankearAnuncios`) são o que os testes cobrem; as de banco só buscam.
 */
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

const TETO_DE_FALAS = 220;
const TETO_DA_FALA = 280;

/** Fala útil para a voz do cliente: sem link, sem número de documento, sem fala de uma palavra. `null` descarta. */
export function limparFala(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const t = texto
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\b\d[\d.\-/]{7,}\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length < 14 || t.split(" ").length < 3) return null;
  return t.slice(0, TETO_DA_FALA);
}

export interface VozDoCliente {
  compraram: string[];
  naoCompraram: string[];
}

export async function vozDoCliente(admin: Admin, organizationId: string, dias: number): Promise<VozDoCliente> {
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const { data: vendas, error: e1 } = await admin
    .from("revenue_ledger")
    .select("contact_id")
    .eq("organization_id", organizationId)
    .gt("amount_cents", 0)
    .gte("occurred_at", desde)
    .limit(3000);
  if (e1) throw new Error(e1.message);
  const pagantes = new Set((vendas ?? []).map((v: { contact_id: string | null }) => v.contact_id).filter((c): c is string => Boolean(c)));

  const { data: falas, error: e2 } = await admin
    .from("messages")
    .select("contact_id, body, media_derived_text")
    .eq("organization_id", organizationId)
    .eq("direction", "inbound")
    .gte("created_at", desde)
    .order("created_at", { ascending: false })
    .limit(6000);
  if (e2) throw new Error(e2.message);

  const voz: VozDoCliente = { compraram: [], naoCompraram: [] };
  const vistas = new Set<string>();
  for (const f of (falas ?? []) as { contact_id: string | null; body: string | null; media_derived_text: string | null }[]) {
    const t = limparFala(f.body ?? f.media_derived_text);
    if (t === null || vistas.has(t.toLowerCase())) continue;
    vistas.add(t.toLowerCase());
    const lista = f.contact_id && pagantes.has(f.contact_id) ? voz.compraram : voz.naoCompraram;
    if (lista.length < TETO_DE_FALAS) lista.push(t);
  }
  return voz;
}

export interface Vencedor {
  anuncio: string;
  titulo: string | null;
  texto: string | null;
  contatos: number;
  compradores: number;
  receitaCents: number;
}

interface ContatoDoAnuncio {
  id: string;
  source_metadata: { ad_id?: string; ad_title?: string; ad_body?: string } | null;
}

/** Os anúncios que mais trouxeram receita, com a copy que estava no ar. Puro. */
export function rankearAnuncios(contatos: readonly ContatoDoAnuncio[], receitaPorContato: ReadonlyMap<string, number>, quantos = 6): Vencedor[] {
  const porAnuncio = new Map<string, Vencedor>();
  for (const c of contatos) {
    const ad = c.source_metadata?.ad_id?.trim();
    if (!ad) continue;
    const v = porAnuncio.get(ad) ?? { anuncio: ad, titulo: null, texto: null, contatos: 0, compradores: 0, receitaCents: 0 };
    v.contatos += 1;
    v.titulo ??= c.source_metadata?.ad_title?.trim() || null;
    v.texto ??= c.source_metadata?.ad_body?.trim() || null;
    const receita = receitaPorContato.get(c.id) ?? 0;
    if (receita > 0) {
      v.compradores += 1;
      v.receitaCents += receita;
    }
    porAnuncio.set(ad, v);
  }
  return [...porAnuncio.values()]
    .filter((v) => v.receitaCents > 0 && (v.titulo || v.texto))
    .sort((a, b) => b.receitaCents - a.receitaCents)
    .slice(0, quantos);
}

export async function vencedores(admin: Admin, organizationId: string, dias: number): Promise<Vencedor[]> {
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const { data: contatos, error: e1 } = await admin
    .from("contacts")
    .select("id, source_metadata")
    .eq("organization_id", organizationId)
    .gte("created_at", desde)
    .not("source_metadata->>ad_id", "is", null)
    .limit(5000);
  if (e1) throw new Error(e1.message);
  const { data: vendas, error: e2 } = await admin
    .from("revenue_ledger")
    .select("contact_id, amount_cents")
    .eq("organization_id", organizationId)
    .gt("amount_cents", 0)
    .gte("occurred_at", desde)
    .limit(5000);
  if (e2) throw new Error(e2.message);
  const receita = new Map<string, number>();
  for (const v of (vendas ?? []) as { contact_id: string | null; amount_cents: number }[]) {
    if (v.contact_id) receita.set(v.contact_id, (receita.get(v.contact_id) ?? 0) + v.amount_cents);
  }
  return rankearAnuncios((contatos ?? []) as ContatoDoAnuncio[], receita);
}

/**
 * A biblioteca do laboratório do piloto (`ads_piloto_testes`, migration 0984): o que os testes fechados ensinaram —
 * ângulo que venceu, que perdeu, contra quem. O Estúdio lê antes de gerar, para não repetir o que já perdeu.
 */
export async function aprendizados(admin: Admin, organizationId: string, quantos = 12): Promise<string[]> {
  const { data, error } = await admin
    .from("ads_piloto_testes")
    .select("aprendizado")
    .eq("organization_id", organizationId)
    .not("aprendizado", "is", null)
    .order("encerrado_em", { ascending: false })
    .limit(quantos);
  if (error) return [];
  return ((data ?? []) as { aprendizado: string }[]).map((x) => x.aprendizado);
}
