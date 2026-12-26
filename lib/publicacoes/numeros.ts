/**
 * Os números dos posts no banco (`posts_numeros`, migration 1001): mede as contas do Instagram conectadas e devolve o
 * que a tela e a lição leem. As chamadas à Meta ficam em `lib/channels/messenger/numeros.ts`; a comparação, em `licao.ts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { CHANNEL_PROVIDER_MESSENGER } from "@/lib/channels/capabilities";
import { NumerosError, numerosDoPost, postsDaConta, soOBasico, type NumerosDoPost, type PostDaConta } from "@/lib/channels/messenger/numeros";
import { logger } from "@/lib/logger";
import { decryptWebhookSecret } from "@/lib/webhooks/secrets";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";

import { DIAS_PARA_COMPARAR, frasesDaLicao, licaoDosPosts, type PostMedido } from "./licao";

const DIA_MS = 86_400_000;
/** Depois disto o post quase não anda: mede uma vez e para. */
const DIAS_MEDINDO = 30;
/** A foto dos 7 dias vale até o 9º: o cron pode ter falhado um dia. */
const FOTO_ATE_DIAS = DIAS_PARA_COMPARAR + 2;
const DIAS_NA_TELA = 90;
const EM_PARALELO = 5;

export interface ContaDoInstagram {
  organizationId: string;
  ref: string;
  nome: string;
  tokenCifrado: string;
}

/** As contas do Instagram vivas — de uma organização ou de todas (cron). Uma por organização e conta. */
export async function contasDoInstagram(db: SupabaseClient, organizationId?: string): Promise<ContaDoInstagram[]> {
  let q = db
    .from("channel_sessions")
    .select("organization_id, messenger_page_id, display_name, messenger_page_token_encrypted")
    .eq("provider", CHANNEL_PROVIDER_MESSENGER)
    .eq("metadata->>social_platform", "instagram")
    .is("archived_at", null)
    .not("messenger_page_token_encrypted", "is", null);
  if (organizationId) q = q.eq("organization_id", organizationId);
  const { data, error } = await q;
  if (error) throw new Error(`numeros: leitura das contas falhou: ${error.message}`);
  const contas = new Map<string, ContaDoInstagram>();
  for (const l of (data ?? []) as { organization_id: string; messenger_page_id: string; display_name: string | null; messenger_page_token_encrypted: string }[]) {
    contas.set(`${l.organization_id}:${l.messenger_page_id}`, {
      organizationId: l.organization_id,
      ref: l.messenger_page_id,
      nome: (l.display_name ?? "").replace(/^Instagram\s*·\s*/, "").trim() || l.messenger_page_id,
      tokenCifrado: l.messenger_page_token_encrypted,
    });
  }
  return [...contas.values()];
}

type Guardado = Pick<PostMedido, "numeros" | "numeros_7d">;

const idadeEmDias = (p: { publicadoEm: string }, agora: Date) => (agora.getTime() - Date.parse(p.publicadoEm)) / DIA_MS;

/** Vale pedir as medidas deste post hoje? Pura. */
export function precisaMedir(p: PostDaConta, guardado: Guardado | undefined, agora: Date): boolean {
  return idadeEmDias(p, agora) <= DIAS_MEDINDO || (guardado?.numeros.views ?? null) === null;
}

/** A foto dos 7 dias: tirada uma vez, na janela certa, e nunca trocada. Pura. */
export function fotoDosSeteDias(p: PostDaConta, medido: NumerosDoPost, guardado: Guardado | undefined, agora: Date): NumerosDoPost | null {
  if (guardado?.numeros_7d) return guardado.numeros_7d;
  const idade = idadeEmDias(p, agora);
  return medido.views !== null && idade >= DIAS_PARA_COMPARAR && idade <= FOTO_ATE_DIAS ? medido : null;
}

export interface Medicao {
  posts: number;
  semPermissao: boolean;
  /** Posts que a Meta recusou por outro motivo. */
  recusados: number;
}

/** Mede uma conta e grava. Falha num post não derruba os outros; falta de permissão para de insistir naquela conta. */
export async function medirConta(db: SupabaseClient, conta: ContaDoInstagram, d: { fetch: typeof fetch; agora: Date }): Promise<Medicao> {
  const token = await decryptWebhookSecret(db, conta.tokenCifrado);
  if (!token) throw new Error("numeros: o acesso da conta não abriu");
  const posts = await postsDaConta(d.fetch, conta.ref, token);
  if (posts.length === 0) return { posts: 0, semPermissao: false, recusados: 0 };

  const { data, error } = await db
    .from("posts_numeros")
    .select("media_id, numeros, numeros_7d")
    .eq("organization_id", conta.organizationId)
    .in("media_id", posts.map((p) => p.id));
  if (error) throw new Error(`numeros: leitura falhou: ${error.message}`);
  const guardados = new Map(((data ?? []) as (Guardado & { media_id: string })[]).map((g) => [g.media_id, g]));

  let semPermissao = false;
  let recusados = 0;
  const linhas: Record<string, unknown>[] = [];
  const aMedir = posts.filter((p) => precisaMedir(p, guardados.get(p.id), d.agora));
  for (let i = 0; i < aMedir.length; i += EM_PARALELO) {
    await Promise.all(
      aMedir.slice(i, i + EM_PARALELO).map(async (p) => {
        const antes = guardados.get(p.id);
        let medido: NumerosDoPost | null = null;
        if (!semPermissao) {
          try {
            medido = await numerosDoPost(d.fetch, p, token);
          } catch (e) {
            if (e instanceof NumerosError && e.semPermissao) semPermissao = true;
            else {
              recusados += 1;
              if (recusados === 1) {
                logger.warn("[numeros-dos-posts] post não medido", { org: conta.organizationId, tipo: p.tipo, codigo: e instanceof NumerosError ? e.codigo : null, erro: e instanceof Error ? e.message : String(e) });
              }
            }
          }
        }
        // Sem medida nova: guarda curtidas e comentários de hoje por cima do que já se sabia, sem apagar as views.
        const { sem_permissao: _velha, ...sabidos } = antes?.numeros ?? soOBasico(p);
        const numeros = medido ?? { ...sabidos, curtidas: p.curtidas, comentarios: p.comentarios, ...(semPermissao ? { sem_permissao: true } : {}) };
        linhas.push({
          organization_id: conta.organizationId,
          conta_ref: conta.ref,
          media_id: p.id,
          tipo: p.tipo,
          legenda: p.legenda,
          link: p.link,
          publicado_em: p.publicadoEm,
          numeros,
          numeros_7d: medido ? fotoDosSeteDias(p, medido, antes, d.agora) : (antes?.numeros_7d ?? null),
          medido_em: d.agora.toISOString(),
        });
      }),
    );
  }
  if (linhas.length > 0) {
    const { error: e2 } = await db.from("posts_numeros").upsert(linhas, { onConflict: "organization_id,media_id" });
    if (e2) throw new Error(`numeros: gravação falhou: ${e2.message}`);
  }
  return { posts: linhas.length, semPermissao, recusados };
}

/** Os posts medidos dos últimos 90 dias, só das contas conectadas agora. */
export async function postsMedidos(db: SupabaseClient, organizationId: string, agora: Date, contas: readonly string[]): Promise<(PostMedido & { medido_em: string })[]> {
  if (contas.length === 0) return [];
  const { data, error } = await db
    .from("posts_numeros")
    .select("id, conta_ref, tipo, legenda, link, publicado_em, numeros, numeros_7d, medido_em")
    .eq("organization_id", organizationId)
    .in("conta_ref", [...contas])
    .gte("publicado_em", new Date(agora.getTime() - DIAS_NA_TELA * DIA_MS).toISOString())
    .order("publicado_em", { ascending: false })
    .limit(200);
  if (error) throw new Error(`numeros: leitura falhou: ${error.message}`);
  return (data ?? []) as (PostMedido & { medido_em: string })[];
}

/** A lição de cada conta em frases, para o gerador do Estúdio. Sem números, vazio: o Estúdio gera sem ela. */
export async function licoesDosPosts(db: SupabaseClient, organizationId: string): Promise<string[]> {
  try {
    const agora = new Date();
    const [contas, fuso] = await Promise.all([contasDoInstagram(db, organizationId), lerFusoDaOrganizacao(db, organizationId)]);
    const posts = await postsMedidos(db, organizationId, agora, contas.map((c) => c.ref));
    return contas.flatMap((c) => frasesDaLicao(licaoDosPosts(posts.filter((p) => p.conta_ref === c.ref), agora, fuso)));
  } catch {
    return [];
  }
}
