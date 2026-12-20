/**
 * /api/v1/area/publica/[org]/sinais — SINAIS DELE (migration 0990).
 *
 * GET: os sinais dela dos últimos dias e o termômetro. POST { tipo }: registra um sinal e devolve o termômetro novo e o
 * `id` dele. PATCH { id, sentimento }: o que ELA sentiu com aquele sinal (0992), até `PRAZO_DO_SENTIMENTO_MS` depois.
 * Os sinais são DELA (`area_sinais`, só o servidor lê): a equipe só conta, pelo evento `sinal_registrado`. Mesma porta da
 * carta do dia (a organização que liga a carta é a do nicho em que isto faz sentido).
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { registrarEvento } from "@/lib/area-do-cliente/eventos";
import { NAO_ENCONTRADA, contextoDaArea } from "@/lib/area-do-cliente/http";
import { JANELA_DIAS, PRAZO_DO_SENTIMENTO_MS, SENTIMENTOS, TIPOS_DE_SINAL, ehSentimento, ehTipoDeSinal, termometroDosSinais, type SinalRegistrado } from "@/lib/area-do-cliente/sinais";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };
const ERRO = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });
const corpo = z.strictObject({ tipo: z.enum(TIPOS_DE_SINAL) });
const corpoDoSentimento = z.strictObject({ id: z.string().uuid(), sentimento: z.enum(SENTIMENTOS) });
/** O que a tela mostra: a janela do termômetro e um pouco mais de história. */
const DIAS_NA_TELA = 30;

async function lerSinais(admin: NonNullable<Awaited<ReturnType<typeof contextoDaArea>>>["admin"], orgId: string, contactId: string): Promise<SinalRegistrado[]> {
  const { data } = await admin
    .from("area_sinais")
    .select("tipo, sentimento, created_at")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .gte("created_at", new Date(Date.now() - DIAS_NA_TELA * 86_400_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(60);
  return ((data ?? []) as { tipo: string; sentimento: string | null; created_at: string }[])
    .filter((s) => ehTipoDeSinal(s.tipo))
    .map((s) => ({ tipo: s.tipo as SinalRegistrado["tipo"], em: s.created_at, sentimento: ehSentimento(s.sentimento) ? s.sentimento : null }));
}

/** Há quantos dias, contado no servidor: a tela não calcula hora na renderização. */
const comDias = (sinais: SinalRegistrado[]) => sinais.map((x) => ({ ...x, dias: Math.max(0, Math.floor((Date.now() - new Date(x.em).getTime()) / 86_400_000)) }));

type Aberta = { admin: NonNullable<Awaited<ReturnType<typeof contextoDaArea>>>["admin"]; orgId: string; contactId: string; sessaoId: string | null };

async function abrir(req: NextRequest, params: Ctx["params"]): Promise<Response | Aberta> {
  const { org: slug } = await params;
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  if (!ctx.sessao) return ERRO(401, "unauthenticated", "Entre na sua área.");
  if (!ctx.org.config.carta_do_dia) return ERRO(404, "not_found", "Os sinais não estão disponíveis.");
  return { admin: ctx.admin, orgId: ctx.org.id, contactId: ctx.sessao.contactId, sessaoId: ctx.sessao.sessaoId ?? null };
}

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const a = await abrir(req, params);
  if (a instanceof Response) return a;
  const sinais = await lerSinais(a.admin, a.orgId, a.contactId);
  return NextResponse.json({ data: { sinais: comDias(sinais), termometro: termometroDosSinais(sinais, new Date()), janela_dias: JANELA_DIAS } }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const a = await abrir(req, params);
  if (a instanceof Response) return a;
  const { admin, orgId, contactId, sessaoId } = a;

  const limite = await checkRateLimit(`area:sinais:${contactId}`, 30, 3600);
  if (!limite.allowed) return ERRO(429, "rate_limited", "Muitos sinais seguidos. Tente mais tarde.");

  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return ERRO(422, "validation_failed", "Escolha um dos sinais.");

  const { data: novo, error } = await admin.from("area_sinais").insert({ organization_id: orgId, contact_id: contactId, tipo: lido.data.tipo }).select("id").single();
  if (error || !novo) return ERRO(500, "internal_error", "Não foi possível guardar agora.");
  await registrarEvento(admin, { organizationId: orgId, contactId, tipo: "sinal_registrado", sessaoId, props: { tipo: lido.data.tipo } });

  const sinais = await lerSinais(admin, orgId, contactId);
  return NextResponse.json(
    { data: { id: (novo as { id: string }).id, sinais: comDias(sinais), termometro: termometroDosSinais(sinais, new Date()), janela_dias: JANELA_DIAS } },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** O que ela sentiu com um sinal DELA, recente: o filtro por organização e contato vem da sessão, nunca do corpo. */
export async function PATCH(req: NextRequest, { params }: Ctx): Promise<Response> {
  const a = await abrir(req, params);
  if (a instanceof Response) return a;
  const { admin, orgId, contactId } = a;

  const limite = await checkRateLimit(`area:sinais:${contactId}`, 30, 3600);
  if (!limite.allowed) return ERRO(429, "rate_limited", "Muitos registros seguidos. Tente mais tarde.");

  const lido = corpoDoSentimento.safeParse(await req.json().catch(() => null));
  if (!lido.success) return ERRO(422, "validation_failed", "Escolha como você ficou.");

  const { data: alterado, error } = await admin
    .from("area_sinais")
    .update({ sentimento: lido.data.sentimento })
    .eq("id", lido.data.id)
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .gte("created_at", new Date(Date.now() - PRAZO_DO_SENTIMENTO_MS).toISOString())
    .select("id");
  if (error) return ERRO(500, "internal_error", "Não foi possível guardar agora.");
  if (!alterado || alterado.length === 0) return ERRO(404, "not_found", "Esse sinal não está mais aberto.");

  const sinais = await lerSinais(admin, orgId, contactId);
  return NextResponse.json({ data: { sinais: comDias(sinais), termometro: termometroDosSinais(sinais, new Date()), janela_dias: JANELA_DIAS } }, { headers: { "Cache-Control": "no-store" } });
}
