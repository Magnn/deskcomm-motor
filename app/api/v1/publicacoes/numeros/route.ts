/**
 * GET /api/v1/publicacoes/numeros (viewer+) — os posts dos últimos 90 dias de cada Instagram conectado, com os números
 *   e a lição (`lib/publicacoes/licao.ts`), sempre por conta: comparar contas diferentes não ensina nada.
 * POST /api/v1/publicacoes/numeros (manager+) — mede agora, sem esperar o cron da manhã.
 */
import { randomUUID } from "node:crypto";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { licaoDosPosts } from "@/lib/publicacoes/licao";
import { contasDoInstagram, medirConta, postsMedidos } from "@/lib/publicacoes/numeros";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const admin = createAdminClient();
  const agora = new Date();
  try {
    const [contas, fuso] = await Promise.all([contasDoInstagram(admin, authz.org.orgId), lerFusoDaOrganizacao(admin, authz.org.orgId)]);
    const posts = await postsMedidos(admin, authz.org.orgId, agora, contas.map((c) => c.ref));
    return ok(
      {
        contas: contas.map((c) => {
          const daConta = posts.filter((p) => p.conta_ref === c.ref);
          return { ref: c.ref, nome: c.nome, posts: daConta, licao: licaoDosPosts(daConta, agora, fuso) };
        }),
      },
      { requestId },
    );
  } catch (e) {
    return fail("internal_error", e instanceof Error ? e.message : "números não lidos", 500, { requestId });
  }
}

export async function POST(): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "publicacoes" });
  if (!authz.ok) return authz.response;
  const admin = createAdminClient();
  const agora = new Date();
  let posts = 0;
  let falhas = 0;
  let recusados = 0;
  let semPermissao = false;
  try {
    for (const c of await contasDoInstagram(admin, authz.org.orgId)) {
      try {
        const m = await medirConta(admin, c, { fetch, agora });
        posts += m.posts;
        recusados += m.recusados;
        semPermissao ||= m.semPermissao;
      } catch (e) {
        falhas += 1;
        logger.warn("[numeros-dos-posts] conta não medida", { requestId, erro: e instanceof Error ? e.message : String(e) });
      }
    }
  } catch (e) {
    return fail("internal_error", e instanceof Error ? e.message : "contas não lidas", 500, { requestId });
  }
  if (posts > 0) {
    await audit({
      action: "publicacao.numeros_medidos",
      organizationId: authz.org.orgId,
      actorUserId: authz.user.id,
      resourceType: "publicacao",
      requestId,
      metadata: { posts, falhas, recusados },
    });
  }
  return ok({ posts, falhas, recusados, sem_permissao: semPermissao }, { requestId });
}
