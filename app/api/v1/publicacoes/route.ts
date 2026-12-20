/**
 * GET /api/v1/publicacoes?de=<ISO>&ate=<ISO> (viewer+) — as publicações do período e as contas que publicam.
 * POST /api/v1/publicacoes (manager+) — agenda um post, Reels ou Story (`lib/publicacoes/regras.ts`).
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { corpoDaPublicacao, validarContra } from "@/lib/publicacoes/entrada";
import { COLUNAS_DA_PUBLICACAO, contasPublicaveis, urlDaMidia } from "@/lib/publicacoes/servidor";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const de = new Date(req.nextUrl.searchParams.get("de") ?? "");
  const ate = new Date(req.nextUrl.searchParams.get("ate") ?? "");
  if (Number.isNaN(de.getTime()) || Number.isNaN(ate.getTime()) || ate.getTime() - de.getTime() > 62 * 86_400_000 || ate <= de) {
    return fail("validation_failed", "Período inválido (até 62 dias).", 422, { requestId });
  }
  const admin = createAdminClient();
  const [lista, contas] = await Promise.all([
    admin
      .from("publicacoes")
      .select(COLUNAS_DA_PUBLICACAO)
      .eq("organization_id", authz.org.orgId)
      .gte("agendado_para", de.toISOString())
      .lt("agendado_para", ate.toISOString())
      .order("agendado_para", { ascending: true })
      .limit(500),
    contasPublicaveis(admin, authz.org.orgId).catch(() => null),
  ]);
  if (lista.error || contas === null) return fail("internal_error", lista.error?.message ?? "contas não lidas", 500, { requestId });
  // `midia_url`: o endereço público do arquivo — o Kwai é postado à mão, e a pessoa baixa o vídeo por ele.
  const publicacoes = ((lista.data ?? []) as { midia_path: string | null }[]).map((p) => ({ ...p, midia_url: p.midia_path ? urlDaMidia(p.midia_path) : null }));
  return ok({ publicacoes, contas }, { requestId });
}

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const lido = corpoDaPublicacao.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Publicação inválida.", 422, { requestId });
  const admin = createAdminClient();
  const contas = await contasPublicaveis(admin, authz.org.orgId).catch(() => null);
  if (contas === null) return fail("internal_error", "Contas não lidas.", 500, { requestId });
  const problema = validarContra(lido.data, contas, authz.org.orgId);
  if (problema) return fail("validation_failed", problema, 422, { requestId });
  const { data, error } = await admin
    .from("publicacoes")
    .insert({
      organization_id: authz.org.orgId,
      texto: lido.data.texto,
      formato: lido.data.formato,
      midia_path: lido.data.midia?.caminho ?? null,
      midia_tipo: lido.data.midia?.tipo ?? null,
      contas: lido.data.contas,
      detalhes: lido.data.detalhes,
      agendado_para: lido.data.agendado_para,
      criado_por: authz.user.id,
    })
    .select(COLUNAS_DA_PUBLICACAO)
    .single();
  if (error) return fail("internal_error", error.message, 500, { requestId });
  await audit({
    action: "publicacao.criada",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "publicacao",
    resourceId: (data as { id: string }).id,
    requestId,
    metadata: { formato: lido.data.formato, contas: lido.data.contas.length, agendado_para: lido.data.agendado_para },
  });
  return ok({ publicacao: data }, { requestId });
}
