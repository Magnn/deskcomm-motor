/**
 * POST /api/v1/criativos/[id]/meta (admin) — sobe o criativo na Meta, PAUSADO, ao lado de um anúncio que já vendeu
 * (`lib/plataformas-de-anuncio/meta/anuncio-com-texto-novo.ts`): mesma mídia, mesmo conjunto, só o texto muda. Corpo: `{ "anuncio_base": "<ad id>" }`.
 * Piso admin, como pausar e mudar orçamento: mexe na conta de anúncios, ainda que nada gaste até alguém ligar.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import type { Angulo } from "@/lib/criativos/gerar";
import { ErroNaMeta, subirPausado } from "@/lib/plataformas-de-anuncio/meta/anuncio-com-texto-novo";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaSemConexao } from "../../../ads/meta/_falha";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const corpoSchema = z.object({ anuncio_base: z.string().regex(/^\d{5,30}$/), conjunto: z.string().regex(/^\d{5,30}$/).optional() });

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const { id } = await params;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Escolha o anúncio base.", 422, { requestId });

  const admin = createAdminClient();
  const { data: criativo } = await admin
    .from("criativos")
    .select("id, codigo, angulo, bloqueios, meta_ad_id")
    .eq("organization_id", authz.org.orgId)
    .eq("id", id)
    .maybeSingle();
  if (!criativo) return fail("not_found", "Criativo não encontrado.", 404, { requestId });
  if (criativo.meta_ad_id) return fail("conflict", "Esse criativo já está na Meta.", 409, { requestId });
  if (criativo.bloqueios > 0) return fail("unprocessable", "O fiscal da Meta barrou esse texto. Reescreva antes de subir.", 422, { requestId });

  const credencial = await lerCredencialDeLeitura(admin, authz.org.orgId, "meta_ads");
  if (!credencial.ok) return respostaSemConexao(credencial.motivo, { requestId });

  const a = criativo.angulo as Angulo & { tipo?: string };
  // O vídeo gravado (`/criativos/gravado`) não tem texto para trocar no anúncio: ele sobe como mídia, pelo Gerenciador.
  if (a.tipo === "gravado") return fail("unprocessable", "Vídeo gravado sobe como mídia nova no Gerenciador, com o código no nome.", 422, { requestId });
  let metaAdId: string;
  try {
    metaAdId = await subirPausado(credencial.credencial.accessToken, {
      anuncioBase: corpo.data.anuncio_base,
      ...(corpo.data.conjunto ? { conjunto: corpo.data.conjunto } : {}),
      nome: `${criativo.codigo} | ${a.nome}`.slice(0, 200),
      texto: { texto: a.texto_principal, titulo: a.titulo, descricao: a.descricao },
    });
  } catch (err) {
    if (err instanceof ErroNaMeta) return fail("unprocessable", err.message, 422, { requestId });
    throw err;
  }
  await admin
    .from("criativos")
    .update({ anuncio_base: corpo.data.anuncio_base, meta_ad_id: metaAdId, publicado_em: new Date().toISOString() })
    .eq("organization_id", authz.org.orgId)
    .eq("id", id);
  await audit({
    action: "criativos.na_meta",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "criativos",
    resourceId: id,
    requestId,
    metadata: { codigo: criativo.codigo, anuncio_base: corpo.data.anuncio_base, meta_ad_id: metaAdId },
  });
  return ok({ metaAdId }, { requestId });
}
