/**
 * POST /api/v1/area/publica/[org]/eventos — o que o NAVEGADOR conta ao painel:
 * qual serviço a pessoa viu na tela e o que ela disse que gostaria de receber.
 *
 * Só esses tipos entram por aqui (mais o funil do app no celular, 0994); entrar, abrir material e clicar em
 * comprar são registrados pelo próprio servidor, onde a ação acontece. Exige a
 * sessão da área, e o serviço tem de ser desta organização.
 */
import { recompensarSequencia } from "@/lib/area-do-cliente/recompensas-servidor";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { MAX_TEXTO_DO_EVENTO, registrarEvento } from "@/lib/area-do-cliente/eventos";
import { APARELHOS } from "@/lib/area-do-cliente/aparelho";
import { NAO_ENCONTRADA, contextoDaArea } from "@/lib/area-do-cliente/http";
import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const corpo = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("servico_visto"), servico_id: z.string().uuid() }),
  z.strictObject({ tipo: z.literal("carta_do_dia"), carta: z.number().int().min(1).max(22) }),
  // O funil do app no celular (0994): o aparelho vem do navegador e só serve para separar o funil no painel.
  z.strictObject({
    tipo: z.enum(["app_oferecido", "app_instalar_tocado", "app_instalado"]),
    aparelho: z.enum(APARELHOS),
  }),
  z.strictObject({
    tipo: z.literal("desejo"),
    opcao: z.string().trim().min(1).max(60).optional(),
    texto: z.string().trim().min(1).max(MAX_TEXTO_DO_EVENTO).optional(),
  }),
]);
type Ctx = { params: Promise<{ org: string }> };

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return NextResponse.json({ error: { code: "unauthenticated", message: "Entre na sua área." } }, { status: 401 });

  const limite = await checkRateLimit(`area:eventos:${sessao.sessaoId}`, 60, 60);
  if (!limite.allowed) return NextResponse.json({ error: { code: "rate_limited", message: "Calma." } }, { status: 429 });

  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ error: { code: "validation_failed", message: "Evento inválido." } }, { status: 422 });
  const e = lido.data;
  let sequencia: { seguidos: number; premio: number } | null = null;

  if (e.tipo === "servico_visto") {
    const { data } = await admin
      .from("area_servicos")
      .select("id")
      .eq("id", e.servico_id)
      .eq("organization_id", org.id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: { code: "not_found", message: "Serviço não encontrado." } }, { status: 404 });
    // Uma vista por serviço por sessão: rolar a página de novo não infla o painel.
    const { count } = await admin
      .from("area_eventos")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.id)
      .eq("sessao_id", sessao.sessaoId)
      .eq("tipo", "servico_visto")
      .eq("servico_id", e.servico_id);
    if (!count) {
      await registrarEvento(admin, {
        organizationId: org.id,
        contactId: sessao.contactId,
        tipo: "servico_visto",
        sessaoId: sessao.sessaoId,
        servicoId: e.servico_id,
      });
    }
  } else if (e.tipo === "carta_do_dia") {
    // Uma revelação por pessoa por dia: abrir de novo à tarde não infla o painel.
    const { count } = await admin
      .from("area_eventos")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.id)
      .eq("contact_id", sessao.contactId)
      .eq("tipo", "carta_do_dia")
      .gte("created_at", new Date(Date.now() - 20 * 3_600_000).toISOString());
    if (!count) {
      await registrarEvento(admin, {
        organizationId: org.id,
        contactId: sessao.contactId,
        tipo: "carta_do_dia",
        sessaoId: sessao.sessaoId,
        ref: String(e.carta),
      });
      // A sequência de dias com a carta, e o presente de 7 dias se a empresa paga por ele (`recompensas.ts`).
      const r = await recompensarSequencia(admin, { id: org.id, fuso: org.fuso }, sessao.contactId);
      if (r) sequencia = { seguidos: r.sequencia.seguidos, premio: r.premio };
    }
  } else if (e.tipo === "app_oferecido" || e.tipo === "app_instalar_tocado" || e.tipo === "app_instalado") {
    // Um de cada por sessão: o funil conta pessoas, e voltar à aba não pode inflar "viram como instalar".
    const { count } = await admin
      .from("area_eventos")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.id)
      .eq("sessao_id", sessao.sessaoId)
      .eq("tipo", e.tipo);
    if (!count) {
      await registrarEvento(admin, {
        organizationId: org.id,
        contactId: sessao.contactId,
        tipo: e.tipo,
        sessaoId: sessao.sessaoId,
        props: { aparelho: e.aparelho },
      });
    }
  } else if (e.tipo === "desejo") {
    if (!e.opcao && !e.texto) {
      return NextResponse.json({ error: { code: "validation_failed", message: "Escolha uma opção ou escreva." } }, { status: 422 });
    }
    await registrarEvento(admin, {
      organizationId: org.id,
      contactId: sessao.contactId,
      tipo: "desejo",
      sessaoId: sessao.sessaoId,
      props: { ...(e.opcao ? { opcao: e.opcao } : {}), ...(e.texto ? { texto: e.texto } : {}) },
    });
  }
  return NextResponse.json({ data: { ok: true, ...(sequencia ? { sequencia } : {}) } }, { headers: { "Cache-Control": "no-store" } });
}
