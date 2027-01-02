/**
 * POST /api/v1/criativos/concorrente (manager+) — o ANÚNCIO DO CONCORRENTE: recebe o vídeo ou o print de um anúncio
 * que a pessoa baixou da Biblioteca de Anúncios (multipart: `arquivo`) e devolve a dissecação da estrutura
 * (`lib/criativos/concorrente.ts`). A tela manda essa dissecação ao gerador (`POST /api/v1/criativos`, campo
 * `concorrente`) para escrever os nossos ângulos com a mesma forma.
 *
 * Com `concorrente_id`, a leitura fica na vigia daquela marca (`lib/criativos/vigia.ts`). O arquivo nunca é guardado: é
 * lido na memória e descartado — o anúncio é de outra marca — e esta rota não raspa nada. Síncrona como o gerador: a leitura leva de 20 s a 2 min.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { dissecarConcorrente } from "@/lib/criativos/concorrente";
import { RaioXFalhou } from "@/lib/criativos/raio-x";
import { guardarAnuncio } from "@/lib/criativos/vigia";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { ferramentasDoRaioX } from "@/workers/raio-x-do-video";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** O proxy corta o corpo em ~51 MB (`proxyClientMaxBodySize` no next.config): o teto do vídeo fica abaixo dele. */
const TETO: Record<string, number> = {
  "video/mp4": 50 * 1024 * 1024,
  "video/quicktime": 50 * 1024 * 1024,
  "image/png": 10 * 1024 * 1024,
  "image/jpeg": 10 * 1024 * 1024,
  "image/webp": 10 * 1024 * 1024,
};

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) return fail("validation_failed", "Envie o vídeo ou o print no campo `arquivo`.", 422, { requestId });
  const teto = TETO[arquivo.type];
  if (!teto) return fail("validation_failed", "Envie um vídeo MP4 ou MOV, ou uma imagem PNG, JPG ou WEBP.", 422, { requestId });
  if (arquivo.size > teto) return fail("validation_failed", `O arquivo passa de ${teto / 1024 / 1024} MB.`, 422, { requestId });

  const marca = z.uuid().nullable().safeParse(form?.get("concorrente_id") ?? null);
  if (!marca.success) return fail("validation_failed", "Marca inválida.", 422, { requestId });

  const admin = createAdminClient();
  const orgId = authz.org.orgId;
  if (marca.data) {
    // Antes da leitura: ela custa até 2 minutos e uma chamada de visão.
    const { data } = await admin.from("concorrentes").select("id").eq("organization_id", orgId).eq("id", marca.data).maybeSingle();
    if (!data) return fail("not_found", "Essa marca não está mais na vigia.", 404, { requestId });
  }
  try {
    const { moldura, ...resultado } = await dissecarConcorrente(Buffer.from(await arquivo.arrayBuffer()), arquivo.type, await ferramentasDoRaioX(admin, orgId));
    if (marca.data) await guardarAnuncio(admin, { organizationId: orgId, concorrenteId: marca.data, resultado, moldura, agora: new Date() });
    await audit({
      action: "criativos.concorrente_dissecado",
      organizationId: orgId,
      actorUserId: authz.user.id,
      resourceType: "criativos",
      resourceId: requestId,
      requestId,
      metadata: { tipo: arquivo.type, concorrente_id: marca.data, bytes: arquivo.size, riscos: resultado.riscos.map((r) => r.regra) },
    });
    return ok(resultado, { requestId });
  } catch (e) {
    if (e instanceof RaioXFalhou) return fail("unprocessable", e.message, 422, { requestId });
    logger.error("[criativos/concorrente] a dissecação falhou", { organization_id: orgId, error: e instanceof Error ? e.message : String(e) });
    return fail("internal_error", "Não deu para ler o anúncio agora. Tente de novo.", 500, { requestId });
  }
}
