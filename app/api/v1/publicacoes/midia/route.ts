/**
 * POST /api/v1/publicacoes/midia (manager+) — recebe a foto ou o vídeo do post (multipart, campo `arquivo`) e guarda
 * no bucket público `publicacoes`, que a Meta baixa na hora de publicar. Devolve o caminho e o tipo.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { BUCKET_DAS_PUBLICACOES } from "@/lib/publicacoes/servidor";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TIPOS: Record<string, { ext: string; tipo: "imagem" | "video" }> = {
  "image/jpeg": { ext: "jpg", tipo: "imagem" },
  "image/png": { ext: "png", tipo: "imagem" },
  "video/mp4": { ext: "mp4", tipo: "video" },
  "video/quicktime": { ext: "mov", tipo: "video" },
};
const MAX_BYTES = 300 * 1024 * 1024;

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) return fail("validation_failed", "Mande o arquivo no campo `arquivo`.", 422, { requestId });
  const tipo = TIPOS[arquivo.type];
  if (!tipo) return fail("validation_failed", "Use foto JPG ou PNG, ou vídeo MP4 ou MOV.", 422, { requestId });
  if (arquivo.size > MAX_BYTES) return fail("validation_failed", "O arquivo passa de 300 MB.", 422, { requestId });
  const caminho = `${authz.org.orgId}/${randomUUID()}.${tipo.ext}`;
  const { error } = await createAdminClient()
    .storage.from(BUCKET_DAS_PUBLICACOES)
    .upload(caminho, Buffer.from(await arquivo.arrayBuffer()), { contentType: arquivo.type, upsert: false });
  if (error) return fail("internal_error", `O arquivo não foi guardado: ${error.message}`, 500, { requestId });
  return ok({ caminho, tipo: tipo.tipo, mime: arquivo.type }, { requestId });
}
