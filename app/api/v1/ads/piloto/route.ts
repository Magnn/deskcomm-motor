/**
 * /api/v1/ads/piloto — o piloto de tráfego na tela (docs/features/piloto-de-trafego.md).
 *
 * GET (manager): o modo, a ficha mais recente, as últimas mudanças da conta e as decisões recentes
 * com o veredito dos 7 dias seguintes, e o diário de testes do laboratório (fase 4). PATCH (admin): liga/desliga
 * o modo (sombra / copiloto — este só com a taxa de acerto medida), a carta no WhatsApp, o laboratório e o teto
 * diário de verba do copiloto. Aprovar/recusar/desfazer cada proposta: `decisoes/[id]`.
 *
 * ⚠️ Service role: toda leitura filtra `organization_id` da sessão. A escrita em `organizations` vai
 * pelo admin client pelo mesmo motivo de `/api/v1/settings/routing` (a policy de escrita é só de
 * super-admin de plataforma), com o papel conferido antes.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { taxaDeAcerto } from "@/lib/piloto/avaliacao";
import { copilotoLiberado, podeDesfazer } from "@/lib/piloto/copiloto";
import { cartaLigada, laboratorioLigado, modoDoPiloto, tetoDiarioCents } from "@/lib/piloto/modo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Admin = ReturnType<typeof createAdminClient>;

/** As decisões julgadas pelos 7 dias seguintes, nos últimos 60 dias: é a régua que libera o copiloto. */
async function liberacao(admin: Admin, org: string) {
  const { data } = await admin
    .from("ads_piloto_decisoes")
    .select("acertou")
    .eq("organization_id", org)
    .not("acertou", "is", null)
    .gte("dia", new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10));
  return copilotoLiberado(taxaDeAcerto(((data ?? []) as { acertou: boolean | null }[]).map((x) => x.acertou)));
}

async function lerSettings(admin: ReturnType<typeof createAdminClient>, org: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await admin.from("organizations").select("settings").eq("id", org).maybeSingle();
  if (error) return null;
  return ((data as { settings?: Record<string, unknown> | null } | null)?.settings ?? {}) as Record<string, unknown>;
}

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const org = authz.org.orgId;
  const admin = createAdminClient();

  const settings = await lerSettings(admin, org);
  if (!settings) return fail("internal_error", "Erro ao ler a organização.", 500, { requestId });

  const [ficha, linha, decisoes, testes] = await Promise.all([
    admin.from("ads_piloto_fichas").select("dia, conta_id, texto, ficha, created_at").eq("organization_id", org).order("dia", { ascending: false }).limit(1),
    admin
      .from("ads_linha_do_tempo")
      .select("ocorrido_em, evento, objeto_nome, autor, aplicativo, antes, depois, detalhe")
      .eq("organization_id", org)
      .order("ocorrido_em", { ascending: false })
      .limit(30),
    admin
      .from("ads_piloto_decisoes")
      .select("id, dia, objeto_tipo, objeto_nome, acao, motivo, avaliada_em, acertou, executada_em, recusada_em, motivo_da_recusa, desfeita_em, erro_da_execucao")
      .eq("organization_id", org)
      .order("dia", { ascending: false })
      .limit(40),
    admin
      .from("ads_piloto_testes")
      .select("anuncio_original_nome, estado, hipotese, regra_de_parada, aprendizado, no_ar_em, encerrado_em, created_at, numeros, criativos(codigo, nome:angulo->>nome)")
      .eq("organization_id", org)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  const copiloto = await liberacao(admin, org);
  if (ficha.error || linha.error || decisoes.error || testes.error) return fail("internal_error", "Erro ao ler o piloto.", 500, { requestId });

  return ok(
    {
      modo: modoDoPiloto(settings),
      carta: cartaLigada(settings),
      laboratorio: laboratorioLigado(settings),
      teto_diario_cents: tetoDiarioCents(settings),
      copiloto,
      testes: testes.data ?? [],
      ficha: (ficha.data ?? [])[0] ?? null,
      linha_do_tempo: linha.data ?? [],
      decisoes: ((decisoes.data ?? []) as { acao: string; executada_em: string | null; desfeita_em: string | null }[]).map((d) => ({
        ...d,
        pode_desfazer: podeDesfazer(d.acao, d.executada_em, d.desfeita_em, new Date()),
      })),
    },
    { requestId },
  );
}

const patchSchema = z
  .object({
    modo: z.enum(["desligado", "sombra", "copiloto"]).optional(),
    carta: z.boolean().optional(),
    laboratorio: z.boolean().optional(),
    teto_diario_cents: z.number().int().min(600).max(100_000_000).nullable().optional(),
  })
  .strict();

export async function PATCH(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "ads_piloto" });
  if (!authz.ok) return authz.response;
  const org = authz.org.orgId;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_failed", "Dados inválidos.", 422, { requestId, details: parsed.error.flatten() });

  const admin = createAdminClient();
  const settings = await lerSettings(admin, org);
  if (!settings) return fail("internal_error", "Erro ao ler a organização.", 500, { requestId });
  if (parsed.data.modo === "copiloto" && modoDoPiloto(settings) !== "copiloto") {
    const l = await liberacao(admin, org);
    if (!l.liberado) return fail("unprocessable", l.frase, 422, { requestId });
  }
  const atual = (settings.piloto_trafego && typeof settings.piloto_trafego === "object" ? settings.piloto_trafego : {}) as Record<string, unknown>;
  const novo = { ...atual, ...parsed.data };

  const { error } = await admin.from("organizations").update({ settings: { ...settings, piloto_trafego: novo } }).eq("id", org);
  if (error) return fail("internal_error", "Erro ao salvar.", 500, { requestId });

  void audit({
    action: "ads.piloto_alterado",
    actorUserId: authz.user.id,
    organizationId: org,
    resourceType: "organization",
    resourceId: authz.org.orgId,
    requestId,
    metadata: {
      antes: { modo: modoDoPiloto(settings), carta: cartaLigada(settings), laboratorio: laboratorioLigado(settings), teto_diario_cents: tetoDiarioCents(settings) },
      depois: parsed.data,
    },
  });
  const depois = { piloto_trafego: novo };
  return ok({ modo: modoDoPiloto(depois), carta: cartaLigada(depois), laboratorio: laboratorioLigado(depois) }, { requestId });
}
