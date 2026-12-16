/**
 * GET /api/v1/area/config (viewer+) — a configuração da área do cliente e o
 *   endereço público dela.
 * PUT /api/v1/area/config (manager+) — liga/desliga e ajusta título, frase,
 *   WhatsApp do botão, cor e o endereço público (apelido, único na instalação).
 *   Grava em `organizations.settings.area`, sem tocar no resto de `settings`.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { configDaAreaSchema, lerConfigDaArea } from "@/lib/area-do-cliente/config";
import { origemPublicaDaArea } from "@/lib/area-do-cliente/http";
import { caminhoPublicoDaArea } from "@/lib/area-do-cliente/vocabulario";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "area_do_cliente" });
  if (!authz.ok) return authz.response;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("slug, settings")
    .eq("id", authz.org.orgId)
    .maybeSingle();
  if (error) return fail("internal_error", error.message, 500, { requestId });
  const org = data as { slug: string; settings: unknown } | null;
  if (!org) return fail("not_found", "Organização não encontrada.", 404, { requestId });
  const config = lerConfigDaArea(org.settings);
  // Os números com telefone, para o editor dos perfis das guias do Catálogo (RLS da organização).
  const { data: sessoes } = await supabase
    .from("channel_sessions")
    .select("id, display_name, phone_number, metadata")
    .eq("organization_id", authz.org.orgId)
    .is("archived_at", null)
    .not("phone_number", "is", null)
    .order("created_at", { ascending: true })
    .limit(50);
  const numeros = (
    (sessoes ?? []) as Array<{ id: string; display_name: string | null; phone_number: string; metadata: { nome_no_perfil?: unknown } | null }>
  ).map((s) => {
    const doPerfil = typeof s.metadata?.nome_no_perfil === "string" ? s.metadata.nome_no_perfil.trim() : "";
    // `nome` = como ela aparece e se apresenta (o perfil do WhatsApp); `conexao` = o nome técnico, para achar o número.
    // O nome técnico da CONEXÃO (não de contato): o que a tela de Conexões mostra, ou o telefone.
    const tecnico = s.display_name ? s.display_name.trim() : "";
    return { id: s.id, nome: doPerfil || null, conexao: tecnico.length > 0 ? tecnico : s.phone_number };
  });
  return ok(
    { config, numeros, endereco: `${origemPublicaDaArea(req, config.dominio)}${caminhoPublicoDaArea(org.slug, config.apelido)}` },
    { requestId },
  );
}

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "area_do_cliente" });
  if (!authz.ok) return authz.response;

  const lido = configDaAreaSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) {
    return fail("validation_failed", lido.error.issues[0]?.message ?? "Configuração inválida.", 422, { requestId });
  }
  // Mescla no `settings` atual pelo cliente de serviço: a escrita em `organizations`
  // é de admin pela RLS, e a decisão de papel (manager+) já foi tomada acima.
  const admin = createAdminClient();
  const apelido = lido.data.apelido;
  if (apelido) {
    // O apelido abre `/c/<apelido>`: não pode ser o slug nem o apelido de OUTRA organização da instalação.
    const { data: dono, error: erroDono } = await admin
      .from("organizations")
      .select("id")
      .or(`slug.eq.${apelido},settings->area->>apelido.eq.${apelido}`)
      .neq("id", authz.org.orgId)
      .limit(1);
    if (erroDono) return fail("internal_error", erroDono.message, 500, { requestId });
    if ((dono ?? []).length > 0) {
      return fail("state_conflict", "Esse endereço já é usado por outra empresa. Escolha outro.", 409, { requestId });
    }
  }
  const { data: atual, error: erroLeitura } = await admin
    .from("organizations")
    .select("settings")
    .eq("id", authz.org.orgId)
    .maybeSingle();
  if (erroLeitura) return fail("internal_error", erroLeitura.message, 500, { requestId });
  const settings = ((atual as { settings: Record<string, unknown> | null } | null)?.settings ?? {}) as Record<string, unknown>;
  const { error } = await admin
    .from("organizations")
    // Os depoimentos são da aba Depoimentos (`/api/v1/area/depoimentos`): o formulário desta tela nunca os apaga nem
    // os volta a uma lista antiga que ficou aberta no navegador.
    .update({ settings: { ...settings, area: { ...lido.data, depoimentos: (settings.area as { depoimentos?: unknown } | undefined)?.depoimentos } } })
    .eq("id", authz.org.orgId);
  if (error) return fail("internal_error", error.message, 500, { requestId });

  await audit({
    action: "area.config_alterada",
    organizationId: authz.org.orgId,
    actorUserId: authz.user.id,
    resourceType: "organization",
    resourceId: authz.org.orgId,
    requestId,
    metadata: { ativo: lido.data.ativo, tem_whatsapp: Boolean(lido.data.whatsapp), apelido: apelido ?? null },
  });
  return ok({ config: lido.data }, { requestId });
}
