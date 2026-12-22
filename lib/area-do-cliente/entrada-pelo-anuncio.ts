/**
 * A CONVERSA QUE O ANÚNCIO ABRE (22/12/2026, pedido do dono: "vamos testar anúncios direto pro chat do app"). O anúncio
 * leva a `/c/<org>/conversa`; a pessoa escreve a primeira mensagem SEM login, e só então nascem a ficha, a sessão do
 * app (origem "anuncio", 0999) e a conversa — abrir a página não cria nada (o robô da Meta abre todo link de anúncio).
 *
 * O clique fica guardado como o da página de pré-venda: `fbclid` na ficha e a linha em `meta_ads_click_refs` com o
 * `_fbc`/`_fbp`, o IP e o navegador. É o que já leva a venda feita na conversa ao pixel do site
 * (`lib/conversoes/leitura-da-atribuicao.ts` e `destino-de-mensageria.ts`) — nada novo no envio da conversão.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { clienteDoClique, fbcDoClique } from "@/lib/conversoes/destino-de-mensageria";
import { normalizarUtm } from "@/lib/leads/origem-do-site";
import { logger } from "@/lib/logger";
import { criarClickRef } from "@/lib/plataformas-de-anuncio/captura-de-clique";
import { lerCredencial } from "@/lib/plataformas-de-anuncio/credenciais";
import { transporteMeta } from "@/lib/plataformas-de-anuncio/meta/conversions";

import { receberDaArea } from "./chat";
import { registrarEvento } from "./eventos";
import { criarSessao, type OrgDaArea, type SessaoCriada } from "./sessao";

/** O que a página manda: a primeira mensagem, o nome se ela deu, e a query do anúncio como chegou. */
export const primeiraMensagemSchema = z.strictObject({
  texto: z.string().trim().min(1).max(4000),
  nome: z.string().trim().min(1).max(80).optional(),
  clique: z.record(z.string().max(40), z.string().max(500)).refine((o) => Object.keys(o).length <= 20).optional(),
  /** O id do Lead que o pixel do navegador disparou: o servidor manda o MESMO, e a Meta conta uma vez só. */
  evento: z.string().regex(/^[\w-]{8,80}$/).optional(),
});
export type PrimeiraMensagem = z.infer<typeof primeiraMensagemSchema>;

/** A query da página do anúncio (`/c/<org>/conversa`): só as chaves do clique atravessam. */
const CHAVES_DO_CLIQUE = /^(fbclid|_fbc|_fbp|utm_[a-z]+)$/;

export function cliqueDaQuery(query: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(query)) {
    const valor = Array.isArray(v) ? v[0] : v;
    if (CHAVES_DO_CLIQUE.test(k) && typeof valor === "string" && valor.length > 0) out[k] = valor.slice(0, 500);
  }
  return out;
}

/** Identificador da Meta (`fbclid`, `_fbc`, `_fbp`): sem espaço, tamanho razoável — o mesmo crivo da captura. */
function idDaMeta(v: unknown): string | null {
  return typeof v === "string" && /^[\w.-]{8,300}$/.test(v) ? v : null;
}

/** De onde ela veio, para a ficha e para a linha do clique. Só chaves conhecidas atravessam. Pura. */
export function origemDoAnuncio(clique: Record<string, string> | undefined): {
  sourceMetadata: Record<string, unknown>;
  queryDoClique: Record<string, string> | null;
  daMeta: boolean;
} {
  const q = clique ?? {};
  // `normalizarUtm` também guarda o `fbclid`; aqui ele tem lugar próprio (e passa pelo crivo de identificador).
  const utm = Object.fromEntries(Object.entries(normalizarUtm(q)).filter(([k]) => k.startsWith("utm_")));
  const fbclid = idDaMeta(q.fbclid);
  const fbc = idDaMeta(q._fbc);
  const fbp = idDaMeta(q._fbp);
  const sourceMetadata: Record<string, unknown> = {
    // `origem: site` é o que a leitura da atribuição reconhece como clique de página da Meta.
    origem: "site",
    entrada: "app",
    ...(fbclid ? { fbclid } : {}),
    ...(Object.keys(utm).length > 0 ? { utm } : {}),
  };
  const temClique = fbclid !== null || fbc !== null || Object.keys(utm).length > 0;
  const queryDoClique = temClique
    ? { ...utm, ...(fbclid ? { fbclid } : {}), ...(fbc ? { _fbc: fbc } : {}), ...(fbp ? { _fbp: fbp } : {}) }
    : null;
  // Anúncio da Meta é o que traz o clique dela; só `utm` (link da bio, de outra rede) é visita do site.
  return { sourceMetadata, queryDoClique, daMeta: fbclid !== null || fbc !== null };
}

/** O teto do Lead pelo servidor: a primeira mensagem dela não espera pela Meta. */
const TETO_DO_LEAD_MS = 1500;

/**
 * O LEAD PELO SERVIDOR, com o id do navegador — o que o bloqueador ou o iPhone cortou do pixel chega por aqui, com o
 * clique (`fbc`/`fbp`), o IP, o navegador e o id do contato. O mesmo molde do botão da landing
 * (`app/api/v1/anuncios/meta/[org]/route.ts`). Nunca lança e nunca segura a mensagem mais que `TETO_DO_LEAD_MS`.
 */
export async function leadDoAnuncioPeloServidor(
  admin: SupabaseClient,
  organizationId: string,
  args: { eventoId: string; contactId: string; clique: Record<string, string>; ip: string | null; ua: string | null; pagina: string },
): Promise<void> {
  try {
    const credencial = await lerCredencial(admin, organizationId, "meta_ads");
    if (!credencial.ok) return;
    const fbp = typeof args.clique._fbp === "string" && /^[\w.-]{8,300}$/.test(args.clique._fbp) ? args.clique._fbp : null;
    const envio = transporteMeta.enviar(credencial.credencial, {
      organizationId,
      leadId: args.contactId,
      evento: "Lead",
      eventoId: args.eventoId,
      ocorridoEm: new Date(),
      cliqueDeOrigem: "",
      telefone: null,
      pixelDoSite: true,
      paginaDoSite: args.pagina.slice(0, 500),
      fbc: fbcDoClique(args.clique, new Date().toISOString()),
      fbp,
      cliente: clienteDoClique(args.clique, args.ip, args.ua),
      identidade: { idExterno: args.contactId },
      moeda: "BRL",
      valorCentavos: null,
    });
    const r = await Promise.race([envio, new Promise<null>((ok) => setTimeout(() => ok(null), TETO_DO_LEAD_MS))]);
    if (r && r.tipo !== "ok") logger.warn("[area.anuncio] Lead recusado pelo servidor", { detalhe: r.detalhe?.slice(0, 200) });
  } catch (err) {
    logger.warn("[area.anuncio] Lead pelo servidor falhou", { erro: err instanceof Error ? err.message.slice(0, 160) : "desconhecido" });
  }
}

export type AberturaPeloAnuncio =
  | { ok: true; sessao: SessaoCriada; mensagem: unknown }
  | { ok: false; motivo: "ficha" }
  // A ficha e a sessão já existem: a página guarda a sessão e a próxima tentativa vai pelo chat, sem outra ficha.
  | { ok: false; motivo: "sem_conversa" | "falhou"; sessao: SessaoCriada };

export async function abrirConversaPeloAnuncio(
  admin: SupabaseClient,
  org: OrgDaArea,
  entrada: PrimeiraMensagem & { ip: string | null; ua: string | null; pagina: string },
): Promise<AberturaPeloAnuncio> {
  const { sourceMetadata, queryDoClique, daMeta } = origemDoAnuncio(entrada.clique);
  const { data: novo, error } = await admin
    .from("contacts")
    // Sem o clique da Meta (link compartilhado, digitado, só com utm) não é anúncio: entra como do site.
    .insert({ organization_id: org.id, name: entrada.nome ?? null, source: daMeta ? "meta_ads" : "site", source_metadata: sourceMetadata })
    .select("id")
    .single();
  if (error || !novo) return { ok: false, motivo: "ficha" };
  const contactId = (novo as { id: string }).id;

  if (queryDoClique) {
    // `__ip`/`__ua` como na captura da landing: a venda, dias depois, sai com o navegador e o IP do clique.
    // Perder esta linha só perde atribuição; a conversa segue.
    await criarClickRef(admin, "meta_ads_click_refs", org.id, {
      utm: normalizarUtm(queryDoClique),
      query_raw: { ...queryDoClique, ...(entrada.ip ? { __ip: entrada.ip.slice(0, 64) } : {}), ...(entrada.ua ? { __ua: entrada.ua.slice(0, 400) } : {}) },
      contact_id: contactId,
      matched_at: new Date().toISOString(),
    }).catch(() => null);
  }

  if (entrada.evento) {
    await leadDoAnuncioPeloServidor(admin, org.id, { eventoId: entrada.evento, contactId, clique: entrada.clique ?? {}, ip: entrada.ip, ua: entrada.ua, pagina: entrada.pagina });
  }
  const sessao = await criarSessao(admin, org, contactId, "anuncio");
  await registrarEvento(admin, { organizationId: org.id, contactId, tipo: "entrou", sessaoId: sessao.sessaoId, props: { origem: "anuncio" } });
  const r = await receberDaArea(admin, { orgId: org.id, contactId, nome: entrada.nome ?? null, conteudo: { tipo: "texto", texto: entrada.texto } });
  if (!r.ok) return { ok: false, motivo: r.motivo === "sem_conversa" ? "sem_conversa" : "falhou", sessao };
  return { ok: true, sessao, mensagem: r.mensagem };
}
