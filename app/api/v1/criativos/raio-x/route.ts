/**
 * O RAIO-X DO VÍDEO (manager+): por que um vídeo de anúncio perde gente onde perde.
 * POST — pede o raio-x de um anúncio da curva (`GET /api/v1/criativos/retencao`): grava `pendente` em
 *        `criativos_raio_x`, responde na hora e faz o trabalho depois da resposta (`workers/raio-x-do-video.ts`).
 * GET ?ad_id= — o raio-x mais recente daquele anúncio; ?id= — um pedido (a nota antes de postar, `envio/route.ts`).
 */
import { randomUUID } from "node:crypto";

import { after, type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { lerRaioX, lerRaioXPorId } from "@/lib/criativos/raio-x-guardado";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";
import { processarRaioX } from "@/workers/raio-x-do-video";

export const dynamic = "force-dynamic";

const ID_DO_ANUNCIO = z.string().regex(/^[0-9]{5,30}$/, "Anúncio inválido.");

const pedidoSchema = z.object({
  ad_id: ID_DO_ANUNCIO,
  nome: z.string().trim().max(200).default(""),
  curva: z.array(z.number().min(0).max(100)).max(30).default([]),
  segundo_da_queda: z.number().int().min(0).max(60).nullable().default(null),
});

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  // ?id= — a nota antes de postar (sem anúncio); ?ad_id= — o raio-x mais recente do anúncio.
  const id = z.string().uuid().safeParse(req.nextUrl.searchParams.get("id"));
  if (id.success) return ok(await lerRaioXPorId(createAdminClient(), authz.org.orgId, id.data), { requestId });
  const adId = ID_DO_ANUNCIO.safeParse(req.nextUrl.searchParams.get("ad_id"));
  if (!adId.success) return fail("validation_failed", "Anúncio inválido.", 422, { requestId });
  return ok(await lerRaioX(createAdminClient(), authz.org.orgId, adId.data), { requestId });
}

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const lido = pedidoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Pedido inválido.", 422, { requestId });

  const admin = createAdminClient();
  const orgId = authz.org.orgId;
  // Um pedido em andamento por anúncio: clicar de novo acompanha o que já está rodando.
  const atual = await lerRaioX(admin, orgId, lido.data.ad_id);
  if (atual?.status === "pendente") return ok(atual, { requestId });

  const { data, error } = await admin
    .from("criativos_raio_x")
    .insert({
      organization_id: orgId,
      meta_ad_id: lido.data.ad_id,
      nome: lido.data.nome,
      curva: lido.data.curva,
      segundo_da_queda: lido.data.segundo_da_queda,
      pedido_por: authz.user.id,
    })
    .select("id")
    .single();
  if (error || !data) return fail("internal_error", "Não deu para pedir o raio-x agora.", 500, { requestId });
  const id = (data as { id: string }).id;

  await audit({
    action: "criativos.raio_x_pedido",
    organizationId: orgId,
    actorUserId: authz.user.id,
    resourceType: "criativos_raio_x",
    resourceId: id,
    requestId,
    metadata: { meta_ad_id: lido.data.ad_id, segundo_da_queda: lido.data.segundo_da_queda },
  });
  after(() => processarRaioX(orgId, id));
  return ok(await lerRaioX(admin, orgId, lido.data.ad_id), { requestId, status: 201 });
}
