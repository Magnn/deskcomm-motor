/**
 * /api/v1/criativos/gravado (manager+) — o editor do vídeo gravado (`lib/criativos/video.ts`, fase 2 do Estúdio).
 *
 * POST `{ nome, cta, proporcao }`: pede ao produtor um bilhete de envio e guarda o vídeo como criativo com código
 * CR-XXXXX (`angulo.tipo = "gravado"`), para o anúncio que o usar levar o código no nome e a receita voltar a ele.
 * Devolve o endereço para o navegador mandar o arquivo DIRETO ao produtor — até 300 MB, que o proxy deste app não
 * seguraria. GET `?id=` acompanha a edição (`aguardando_envio` até o arquivo chegar).
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { novoCodigo } from "@/lib/criativos/guardados";
import { lerEdicaoDoGravado, pedirBilheteDoGravado, VideoIndisponivel } from "@/lib/criativos/video";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const pedidoSchema = z.object({
  nome: z.string().trim().max(120).default(""),
  cta: z.string().trim().max(40).default(""),
  proporcao: z.enum(["9:16", "4:5", "1:1"]).default("9:16"),
});

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const pedido = pedidoSchema.safeParse(await req.json().catch(() => ({})));
  if (!pedido.success) return fail("validation_failed", "Pedido inválido.", 422, { requestId });
  const nome = pedido.data.nome || "Vídeo gravado";

  let bilhete: { producao: string; envio: string };
  try {
    bilhete = await pedirBilheteDoGravado({ nome, cta: pedido.data.cta, proporcao: pedido.data.proporcao });
  } catch (err) {
    if (err instanceof VideoIndisponivel) return fail("unprocessable", err.message, 422, { requestId });
    throw err;
  }
  const { data, error } = await createAdminClient()
    .from("criativos")
    .insert({
      organization_id: authz.org.orgId,
      codigo: novoCodigo(),
      briefing: {},
      angulo: { tipo: "gravado", nome, gravado: { producao: bilhete.producao, proporcao: pedido.data.proporcao, cta: pedido.data.cta } },
      criado_por: authz.user.id,
    })
    .select("id, codigo")
    .single();
  if (error) throw new Error(error.message);
  const criativo = data as { id: string; codigo: string };
  await audit({
    action: "criativos.gravado_enviado",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "criativos",
    resourceId: criativo.id,
    requestId,
    metadata: { codigo: criativo.codigo, proporcao: pedido.data.proporcao },
  });
  return ok({ id: criativo.id, codigo: criativo.codigo, envio: bilhete.envio }, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "criativos" });
  if (!authz.ok) return authz.response;
  const id = z.string().uuid().safeParse(req.nextUrl.searchParams.get("id"));
  if (!id.success) return fail("validation_failed", "Informe o id.", 422, { requestId });
  const { data } = await createAdminClient()
    .from("criativos")
    .select("id, codigo, angulo")
    .eq("organization_id", authz.org.orgId)
    .eq("id", id.data)
    .maybeSingle();
  const linha = data as { codigo: string; angulo: { gravado?: { producao: string } } } | null;
  if (!linha?.angulo.gravado) return fail("not_found", "Vídeo gravado não encontrado.", 404, { requestId });
  try {
    const estado = await lerEdicaoDoGravado(linha.angulo.gravado.producao);
    return ok({ codigo: linha.codigo, ...(estado ?? { pronto: false, falhou: false, etapa: "aguardando_envio", erro: null, plano: null, video: null, capa: null }) }, { requestId });
  } catch (err) {
    if (err instanceof VideoIndisponivel) return fail("unprocessable", err.message, 422, { requestId });
    throw err;
  }
}
