/**
 * /api/v1/criativos/concorrentes/anuncios/[id] (manager+) — um anúncio da vigia.
 * PATCH `{ situacao: "no_ar" | "saiu" }` diz se ele continua rodando; `{ no_ar_desde: "AAAA-MM-DD" | null }` corrige a
 * data que a visão leu do print. DELETE — apaga a leitura (enviado por engano).
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { dataDeInicio } from "@/lib/criativos/concorrente";
import { marcarOlhada } from "@/lib/criativos/vigia";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const corpoSchema = z.union([
  z.object({ situacao: z.enum(["no_ar", "saiu"]) }).strict(),
  z.object({ no_ar_desde: z.string().refine((v) => dataDeInicio(v) !== null).nullable() }).strict(),
]);

async function entrar(ctx: Ctx, requestId: string) {
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return { resposta: authz.response };
  const id = z.string().uuid().safeParse((await ctx.params).id);
  if (!id.success) return { resposta: fail("not_found", "Anúncio não encontrado.", 404, { requestId }) };
  return { id: id.data, orgId: authz.org.orgId, userId: authz.user.id };
}

export async function PATCH(req: NextRequest, ctx: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const e = await entrar(ctx, requestId);
  if (e.resposta) return e.resposta;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Confira a data: ela precisa existir e não pode estar no futuro.", 422, { requestId });

  const admin = createAdminClient();
  const agora = new Date();
  const mudanca =
    "no_ar_desde" in corpo.data
      ? corpo.data
      : corpo.data.situacao === "no_ar"
        ? { visto_em: agora.toISOString(), saiu_em: null }
        : // `visto_em` fica: os dias no ar contam até a última vez que alguém o viu.
          { saiu_em: agora.toISOString() };
  const { data, error } = await admin
    .from("concorrente_anuncios")
    .update(mudanca)
    .eq("organization_id", e.orgId)
    .eq("id", e.id)
    .select("concorrente_id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return fail("not_found", "Anúncio não encontrado.", 404, { requestId });
  if ("situacao" in corpo.data) await marcarOlhada(admin, e.orgId, data.concorrente_id as string, agora);
  await audit({ action: "criativos.anuncio_vigiado_atualizado", organizationId: e.orgId, actorUserId: e.userId, resourceType: "concorrente_anuncio", resourceId: e.id, requestId, metadata: corpo.data });
  return ok({ id: e.id }, { requestId });
}

export async function DELETE(_req: NextRequest, ctx: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const e = await entrar(ctx, requestId);
  if (e.resposta) return e.resposta;
  const { data, error } = await createAdminClient().from("concorrente_anuncios").delete().eq("organization_id", e.orgId).eq("id", e.id).select("id");
  if (error) throw new Error(error.message);
  if ((data ?? []).length === 0) return fail("not_found", "Anúncio não encontrado.", 404, { requestId });
  await audit({ action: "criativos.anuncio_vigiado_removido", organizationId: e.orgId, actorUserId: e.userId, resourceType: "concorrente_anuncio", resourceId: e.id, requestId });
  return ok({ id: e.id }, { requestId });
}
