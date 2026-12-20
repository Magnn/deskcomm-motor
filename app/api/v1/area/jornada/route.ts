/**
 * GET /api/v1/area/jornada (viewer+) — a jornada no app: quantas clientes estão em cada estado hoje (com as
 * primeiras de cada um, para abrir a ficha) e o funil por semana da primeira entrada. Regra em
 * `lib/area-do-cliente/jornada.ts`; leitura em `jornada-servidor.ts`, presa à organização da sessão.
 */
import { randomUUID } from "node:crypto";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { ok, fail } from "@/lib/api/wrappers";
import { diaNoFuso } from "@/lib/area-do-cliente/dados";
import { contarEstados, coortes } from "@/lib/area-do-cliente/jornada";
import { fusoDaOrg, lerFatosDaJornada } from "@/lib/area-do-cliente/jornada-servidor";
import { requireRole } from "@/lib/auth/require-role";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "area_do_cliente" });
  if (!authz.ok) return authz.response;
  try {
    const pool = getRequestPool();
    const fuso = await fusoDaOrg(pool, authz.org.orgId);
    const hoje = diaNoFuso(new Date().toISOString(), fuso);
    const fatos = await lerFatosDaJornada(pool, authz.org.orgId, fuso);
    return ok({ hoje, pessoas: fatos.length, estados: contarEstados(fatos, hoje), coortes: coortes(fatos, hoje) }, { requestId });
  } catch (err) {
    return fail("internal_error", err instanceof Error ? err.message : "falha ao ler a jornada", 500, { requestId });
  }
}
