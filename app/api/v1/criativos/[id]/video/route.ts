/**
 * /api/v1/criativos/[id]/video (manager+) — o vídeo do criativo (`lib/criativos/video.ts`).
 * POST `{ "proporcao": "9:16" | "1:1" | "4:5" }` manda o roteiro ao produtor de vídeo; GET acompanha a produção.
 * A produção fica no próprio ângulo (`angulo.video`), sem coluna nova: é estado do produtor, não do CRM.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import type { Angulo } from "@/lib/criativos/gerar";
import { cenasDoRoteiro, lerVideo, pedirVideo, VideoIndisponivel } from "@/lib/criativos/video";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
type AnguloComVideo = Angulo & { video?: { producao: string; proporcao: string } };
const corpoSchema = z.object({ proporcao: z.enum(["9:16", "1:1", "4:5"]).default("9:16") });

async function lerCriativo(orgId: string, id: string) {
  const { data } = await createAdminClient()
    .from("criativos")
    .select("id, codigo, briefing, angulo")
    .eq("organization_id", orgId)
    .eq("id", id)
    .maybeSingle();
  return data as { id: string; codigo: string; briefing: { produto?: string }; angulo: AnguloComVideo } | null;
}

export async function GET(_req: NextRequest, { params }: Ctx): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const criativo = await lerCriativo(authz.org.orgId, (await params).id);
  if (!criativo) return fail("not_found", "Criativo não encontrado.", 404, { requestId });
  if (!criativo.angulo.video) return ok(null, { requestId });
  try {
    return ok(await lerVideo(criativo.angulo.video.producao), { requestId });
  } catch (err) {
    if (err instanceof VideoIndisponivel) return fail("unprocessable", err.message, 422, { requestId });
    throw err;
  }
}

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => ({})));
  if (!corpo.success) return fail("validation_failed", "Formato inválido.", 422, { requestId });
  const id = (await params).id;
  const criativo = await lerCriativo(authz.org.orgId, id);
  if (!criativo) return fail("not_found", "Criativo não encontrado.", 404, { requestId });
  const a = criativo.angulo;
  if (!Array.isArray(a.roteiro_video)) return fail("unprocessable", "Esse criativo não tem roteiro de vídeo.", 422, { requestId });
  if (a.fiscal?.some((x) => x.gravidade === "bloqueia")) return fail("unprocessable", "O fiscal da Meta barrou esse texto. Reescreva antes do vídeo.", 422, { requestId });

  const { data: org } = await createAdminClient().from("organizations").select("name").eq("id", authz.org.orgId).maybeSingle();
  let producao: string;
  try {
    producao = await pedirVideo({
      nome: `${criativo.codigo} ${a.nome}`.slice(0, 80),
      marca: String(org?.name ?? criativo.briefing.produto ?? a.nome).slice(0, 60),
      cta: a.botao.slice(0, 40),
      proporcao: corpo.data.proporcao,
      cenas: cenasDoRoteiro(a.roteiro_video),
    });
  } catch (err) {
    if (err instanceof VideoIndisponivel) return fail("unprocessable", err.message, 422, { requestId });
    throw err;
  }
  await createAdminClient()
    .from("criativos")
    .update({ angulo: { ...a, video: { producao, proporcao: corpo.data.proporcao } } })
    .eq("organization_id", authz.org.orgId)
    .eq("id", id);
  await audit({
    action: "criativos.video_pedido",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "criativos",
    resourceId: id,
    requestId,
    metadata: { codigo: criativo.codigo, proporcao: corpo.data.proporcao, cenas: a.roteiro_video.length },
  });
  return ok({ producao }, { requestId });
}
