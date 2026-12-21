/**
 * POST /api/v1/criativos/raio-x/envio (manager+) — a NOTA ANTES DE POSTAR: recebe um vídeo que ainda não foi ao ar
 * (multipart: `arquivo` + `curva`, a curva média da conta que a tela já tem) e responde na hora com o pedido
 * `pendente`; a análise roda depois da resposta (`workers/raio-x-do-video.ts`), com o arquivo na memória.
 *
 * O vídeo NÃO é guardado: criativo que não foi ao ar não vai para bucket nenhum, muito menos o público das
 * publicações. Se o processo cair no meio, a linha fica pendente e a leitura a dá por interrompida em 10 min.
 * A tela acompanha por `GET /api/v1/criativos/raio-x?id=`.
 */
import { randomUUID } from "node:crypto";

import { after, type NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { lerRaioXPorId } from "@/lib/criativos/raio-x-guardado";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";
import { processarRaioX } from "@/workers/raio-x-do-video";

export const dynamic = "force-dynamic";

/** O proxy corta o corpo em ~51 MB (`proxyClientMaxBodySize` no next.config): o teto aqui fica abaixo dele. */
const BYTES_MAXIMOS_DO_ENVIO = 50 * 1024 * 1024;
const TIPOS = new Set(["video/mp4", "video/quicktime"]);
const curvaSchema = z.array(z.number().min(0).max(100)).max(30);

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) return fail("validation_failed", "Envie o vídeo no campo `arquivo`.", 422, { requestId });
  if (!TIPOS.has(arquivo.type)) return fail("validation_failed", "Envie um vídeo MP4 ou MOV.", 422, { requestId });
  if (arquivo.size > BYTES_MAXIMOS_DO_ENVIO) return fail("validation_failed", "O vídeo passa de 50 MB.", 422, { requestId });
  let curvaCrua: unknown = [];
  try {
    curvaCrua = JSON.parse(String(form?.get("curva") ?? "[]"));
  } catch {
    curvaCrua = null;
  }
  const curva = curvaSchema.safeParse(curvaCrua);
  if (!curva.success) return fail("validation_failed", "Curva média inválida.", 422, { requestId });
  const nome = (arquivo.name || "Vídeo enviado").slice(0, 200);
  const video = Buffer.from(await arquivo.arrayBuffer());

  const admin = createAdminClient();
  const orgId = authz.org.orgId;
  const { data, error } = await admin
    .from("criativos_raio_x")
    .insert({ organization_id: orgId, origem: "envio", nome, curva: curva.data, pedido_por: authz.user.id })
    .select("id")
    .single();
  if (error || !data) return fail("internal_error", "Não deu para pedir a nota agora.", 500, { requestId });
  const id = (data as { id: string }).id;

  await audit({
    action: "criativos.nota_antes_de_postar",
    organizationId: orgId,
    actorUserId: authz.user.id,
    resourceType: "criativos_raio_x",
    resourceId: id,
    requestId,
    metadata: { bytes: arquivo.size, tipo: arquivo.type },
  });
  after(() => processarRaioX(orgId, id, video));
  return ok(await lerRaioXPorId(admin, orgId, id), { requestId, status: 201 });
}
