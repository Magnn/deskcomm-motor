/**
 * GET /api/v1/area/depoimentos (viewer+) — os áudios que a agente coletou na conversa, para ouvir, e quais estão na
 *   página dos quizzes.
 * POST /api/v1/area/depoimentos (manager+) — `{ storage_path, publicar: true, texto, quiz? }` copia o áudio para o
 *   bucket público da área e o põe na página; `{ storage_path, publicar: false }` tira e apaga a cópia pública.
 *   Grava só `organizations.settings.area.depoimentos`. Regra em `lib/area-do-cliente/depoimentos.ts`.
 */
import { randomUUID } from "node:crypto";

import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import {
  caminhoNaPagina,
  coletadosDosAgentes,
  comODepoimento,
  NOME_NA_PAGINA,
  semODepoimento,
  type AudioDoAgente,
  type DepoimentoDaPagina,
} from "@/lib/area-do-cliente/depoimentos";
import { BUCKET_DA_MIDIA_DA_AREA } from "@/lib/area-do-cliente/midia";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BUCKET_DAS_PROVAS = "whatsapp-media";
const VALIDADE_DO_LINK_S = 60 * 60;

type Admin = ReturnType<typeof createAdminClient>;

async function lerColetados(admin: Admin, orgId: string) {
  const { data, error } = await admin.from("ai_agents").select("config").eq("organization_id", orgId);
  if (error) throw new Error(error.message);
  const listas = (data ?? []).map(
    (a) => ((a as { config: { pricing?: { social_proof?: { audios?: AudioDoAgente[] } } } | null }).config?.pricing?.social_proof?.audios ?? null),
  );
  return coletadosDosAgentes(orgId, listas);
}

async function lerSettings(admin: Admin, orgId: string): Promise<Record<string, unknown>> {
  const { data, error } = await admin.from("organizations").select("settings").eq("id", orgId).maybeSingle();
  if (error) throw new Error(error.message);
  return ((data as { settings: Record<string, unknown> | null } | null)?.settings ?? {}) as Record<string, unknown>;
}

function depoimentosDaPagina(settings: Record<string, unknown>): DepoimentoDaPagina[] {
  const area = (settings.area ?? {}) as { depoimentos?: DepoimentoDaPagina[] };
  return Array.isArray(area.depoimentos) ? area.depoimentos : [];
}

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "area_do_cliente" });
  if (!authz.ok) return authz.response;
  const admin = createAdminClient();
  const orgId = authz.org.orgId;
  try {
    const [coletados, settings] = await Promise.all([lerColetados(admin, orgId), lerSettings(admin, orgId)]);
    const naPagina = new Map(depoimentosDaPagina(settings).filter((d) => d.audio).map((d) => [d.audio!, d]));
    const itens = await Promise.all(
      coletados.map(async (c) => {
        const { data } = await admin.storage.from(BUCKET_DAS_PROVAS).createSignedUrl(c.storage_path, VALIDADE_DO_LINK_S);
        const publicado = naPagina.get(caminhoNaPagina(orgId, c.storage_path)) ?? null;
        return {
          storage_path: c.storage_path,
          assunto: c.assunto,
          texto: publicado?.texto ?? c.texto,
          quiz: publicado?.quiz ?? null,
          publicado: publicado !== null,
          url: data?.signedUrl ?? null,
        };
      }),
    );
    return ok({ depoimentos: itens }, { requestId });
  } catch (err) {
    return fail("internal_error", err instanceof Error ? err.message : "erro ao ler os depoimentos", 500, { requestId });
  }
}

const corpoSchema = z.discriminatedUnion("publicar", [
  z.object({
    publicar: z.literal(true),
    storage_path: z.string().trim().min(3).max(300),
    texto: z.string().trim().min(3).max(400),
    quiz: z.enum(["sinastria", "prosperidade", "caminhos", "par", "sombra"]).nullish(),
  }),
  z.object({ publicar: z.literal(false), storage_path: z.string().trim().min(3).max(300) }),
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
    // Só áudio coletado DESTA organização: o caminho vem do navegador e nunca é confiado sozinho.
    const coletados = await lerColetados(admin, orgId);
    if (!coletados.some((c) => c.storage_path === corpo.storage_path)) {
      return fail("not_found", "Esse áudio não está entre os depoimentos coletados.", 404, { requestId });
    }
    const destino = caminhoNaPagina(orgId, corpo.storage_path);
    const settings = await lerSettings(admin, orgId);
    const atuais = depoimentosDaPagina(settings);
    let lista: DepoimentoDaPagina[];
    if (corpo.publicar) {
      const novo = { nome: NOME_NA_PAGINA, texto: corpo.texto, audio: destino, ...(corpo.quiz ? { quiz: corpo.quiz } : {}) };
      const r = comODepoimento(atuais, novo);
      if (!r.ok) return fail("state_conflict", "A página já tem 12 depoimentos. Tire um antes de pôr outro.", 409, { requestId });
      const { error: erroCopia } = await admin.storage
        .from(BUCKET_DAS_PROVAS)
        .copy(corpo.storage_path, destino, { destinationBucket: BUCKET_DA_MIDIA_DA_AREA });
      if (erroCopia && !/already exists/i.test(erroCopia.message)) {
        return fail("internal_error", `O áudio não copiou para a página: ${erroCopia.message}`, 500, { requestId });
      }
      lista = r.lista;
    } else {
      lista = semODepoimento(atuais, destino);
      await admin.storage.from(BUCKET_DA_MIDIA_DA_AREA).remove([destino]);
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
      metadata: { audio: destino, quiz: corpo.publicar ? (corpo.quiz ?? null) : null },
    });
    return ok({ publicado: corpo.publicar }, { requestId });
  } catch (err) {
    return fail("internal_error", err instanceof Error ? err.message : "erro ao gravar o depoimento", 500, { requestId });
  }
}
