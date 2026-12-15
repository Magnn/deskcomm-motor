/**
 * GET /api/v1/area/relatos (viewer+) — as histórias do "Aconteceu?" (`area_relatos`, 0987) que a cliente autorizou
 *   mostrar sem o nome, e quais já estão na página.
 * POST /api/v1/area/relatos (manager+) — `{ relato_id, publicar: true, texto }` põe a história nas páginas (loja da
 *   área e quizzes) com o nome "Cliente"; `{ relato_id, publicar: false }` tira. Grava só
 *   `organizations.settings.area.depoimentos`. A empresa lê antes: a frase pode trazer nome ou detalhe.
 */
import { randomUUID } from "node:crypto";

import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { comODepoimento, NOME_NA_PAGINA, semODepoimento, type DepoimentoDaPagina } from "@/lib/area-do-cliente/depoimentos";
import { relatosParaPublicar } from "@/lib/area-do-cliente/relatos-servidor";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Admin = ReturnType<typeof createAdminClient>;

async function lerSettings(admin: Admin, orgId: string): Promise<Record<string, unknown>> {
  const { data, error } = await admin.from("organizations").select("settings").eq("id", orgId).maybeSingle();
  if (error) throw new Error(error.message);
  return ((data as { settings: Record<string, unknown> | null } | null)?.settings ?? {}) as Record<string, unknown>;
}

const naPagina = (settings: Record<string, unknown>): DepoimentoDaPagina[] => {
  const lista = ((settings.area ?? {}) as { depoimentos?: DepoimentoDaPagina[] }).depoimentos;
  return Array.isArray(lista) ? lista : [];
};

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "area_do_cliente" });
  if (!authz.ok) return authz.response;
  const admin = createAdminClient();
  try {
    const [relatos, settings] = await Promise.all([relatosParaPublicar(admin, authz.org.orgId), lerSettings(admin, authz.org.orgId)]);
    const publicados = new Map(naPagina(settings).filter((d) => d.relato).map((d) => [d.relato!, d.texto]));
    return ok(
      { relatos: relatos.map((r) => ({ ...r, publicado: publicados.has(r.id), texto: publicados.get(r.id) ?? r.texto })) },
      { requestId },
    );
  } catch (err) {
    return fail("internal_error", err instanceof Error ? err.message : "erro ao ler as histórias", 500, { requestId });
  }
}

const corpoSchema = z.discriminatedUnion("publicar", [
  z.object({ publicar: z.literal(true), relato_id: z.string().uuid(), texto: z.string().trim().min(3).max(400) }),
  z.object({ publicar: z.literal(false), relato_id: z.string().uuid() }),
]);

export async function POST(req: Request): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "area_do_cliente" });
  if (!authz.ok) return authz.response;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return fail("validation_failed", lido.error.issues[0]?.message ?? "Pedido inválido.", 422, { requestId });
  const admin = createAdminClient();
  const orgId = authz.org.orgId;
  const corpo = lido.data;
  try {
    // Só história DESTA organização, autorizada: o id vem do navegador e nunca é confiado sozinho.
    const autorizadas = await relatosParaPublicar(admin, orgId);
    if (!autorizadas.some((r) => r.id === corpo.relato_id)) return fail("not_found", "Essa história não está entre as autorizadas.", 404, { requestId });
    const settings = await lerSettings(admin, orgId);
    let lista: DepoimentoDaPagina[];
    if (corpo.publicar) {
      const r = comODepoimento(naPagina(settings), { nome: NOME_NA_PAGINA, texto: corpo.texto, relato: corpo.relato_id });
      if (!r.ok) return fail("state_conflict", "A página já tem 12 depoimentos. Tire um antes de pôr outro.", 409, { requestId });
      lista = r.lista;
    } else {
      lista = semODepoimento(naPagina(settings), corpo.relato_id);
    }
    const area = { ...((settings.area ?? {}) as Record<string, unknown>), depoimentos: lista };
    const { error } = await admin.from("organizations").update({ settings: { ...settings, area } }).eq("id", orgId);
    if (error) return fail("internal_error", error.message, 500, { requestId });
    await audit({
      action: corpo.publicar ? "area.depoimento_publicado" : "area.depoimento_retirado",
      organizationId: orgId,
      actorUserId: authz.user.id,
      resourceType: "organization",
      resourceId: orgId,
      requestId,
      metadata: { relato: corpo.relato_id },
    });
    return ok({ publicado: corpo.publicar }, { requestId });
  } catch (err) {
    return fail("internal_error", err instanceof Error ? err.message : "erro ao gravar a história", 500, { requestId });
  }
}
