/**
 * GET/POST /api/v1/cron/publicacoes — o calendário de posts (`lib/publicacoes`), a cada minuto.
 *
 * Pega o que está na hora (agendado vencido, Instagram ainda processando, ou preso em "publicando" há 10 min),
 * leva cada um um passo adiante pela Graph API da Meta e grava o resultado por conta. Uma publicação só é pega
 * por um processo (`pegarDaFila`), e o que já saiu numa conta nunca sai de novo (`motor.ts`).
 *
 * Auth: Bearer INTERNAL_CRON_SECRET|INTERNAL_SECRET (fail-closed), como os demais crons. Audita só quando
 * publicou ou falhou alguma coisa.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { processarPublicacao, type DetalhesDaPublicacao } from "@/lib/publicacoes/motor";
import type { ResultadoDaConta } from "@/lib/publicacoes/regras";
import { contasParaPublicar, filaDoMomento, pegarDaFila, urlDaMidia } from "@/lib/publicacoes/servidor";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 240;

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  const admin = createAdminClient();
  const agora = new Date();
  let fila;
  try {
    fila = await filaDoMomento(admin, agora);
  } catch (e) {
    logger.error("[publicacoes] fila não lida", { error: e instanceof Error ? e.message : String(e), requestId });
    return fail("internal_error", "Falha ao ler a fila.", 500, { requestId });
  }
  const desfechos: Record<string, number> = {};
  for (const p of fila) {
    if (!(await pegarDaFila(admin, p))) continue;
    const gravar = async (resultado: Record<string, ResultadoDaConta>) => {
      await admin.from("publicacoes").update({ resultado, updated_at: new Date().toISOString() }).eq("id", p.id);
    };
    try {
      const url = p.midia_path ? urlDaMidia(p.midia_path) : null;
      if (p.midia_path && !url) throw new Error("sem o endereço público do Storage (NEXT_PUBLIC_SUPABASE_URL)");
      const contas = await contasParaPublicar(admin, p.organization_id, p.contas, { fetch, agora });
      const r = await processarPublicacao(
        {
          id: p.id,
          formato: p.formato,
          texto: p.texto,
          midia: url && p.midia_tipo ? { tipo: p.midia_tipo, url } : null,
          contas: p.contas,
          resultado: p.resultado as Record<string, ResultadoDaConta>,
          detalhes: p.detalhes as DetalhesDaPublicacao,
        },
        contas,
        { fetch, agora, gravar },
      );
      await admin.from("publicacoes").update({ status: r.status, resultado: r.resultado, updated_at: new Date().toISOString() }).eq("id", p.id);
      desfechos[r.status] = (desfechos[r.status] ?? 0) + 1;
      // `a_postar` também audita: o que saía sozinho já saiu (o Kwai espera a pessoa).
      if (r.status !== "processando") {
        void audit({
          action: r.status === "publicado" || r.status === "a_postar" ? "publicacao.publicada" : "publicacao.falhou",
          organizationId: p.organization_id,
          bypassedRls: true,
          resourceType: "publicacao",
          resourceId: p.id,
          requestId,
          metadata: { status: r.status, formato: p.formato, contas: p.contas.length },
        });
      }
    } catch (e) {
      // Falha fora das contas (Storage, leitura): volta para a fila; na 5ª vez, falhou.
      const erro = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      const status = p.tentativas + 1 >= 5 ? "falhou" : p.status === "processando" ? "processando" : "agendado";
      await admin.from("publicacoes").update({ status, resultado: { ...p.resultado, _erro: erro }, updated_at: new Date().toISOString() }).eq("id", p.id);
      logger.warn("[publicacoes] publicação não processada", { id: p.id, erro, requestId });
      desfechos.erro = (desfechos.erro ?? 0) + 1;
    }
  }
  return ok({ na_fila: fila.length, desfechos }, { requestId });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handle(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handle(req);
}
