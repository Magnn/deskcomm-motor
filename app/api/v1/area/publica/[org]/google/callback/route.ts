/**
 * GET /api/v1/area/publica/[org]/google/callback — o retorno do Google: abre a sessão da área pelo e-mail que o
 * Google confirmou.
 *
 * - Já existe ficha com esse e-mail nesta organização → entra nela (a mesma prova do código por e-mail).
 * - Não existe, mas a pessoa já estava dentro da área pelo link pessoal e a ficha dela não tem e-mail → o e-mail do
 *   Google passa a ser o dela: da próxima vez ela entra com um toque, sem link.
 * - Não existe ficha nenhuma → cria a conta (ficha nova com nome e e-mail) e entra.
 *
 * Toda falha volta para a tela de entrar com `?google=erro`, sem dizer o motivo ao navegador; o motivo vai ao log.
 */
import { NextResponse, type NextRequest } from "next/server";

import { registrarEvento } from "@/lib/area-do-cliente/eventos";
import { appDoGoogleDaArea, caminhoDoRetorno, cookieDoNonce, trocarCodigoPeloEmail, verificarEstado } from "@/lib/area-do-cliente/google";
import { NAO_ENCONTRADA, contextoDaArea, dentroDoLimite, irPara, origemPublicaDaArea, paginaSimples } from "@/lib/area-do-cliente/http";
import { criarSessao, nomeDoCookieDaArea, opcoesDoCookie } from "@/lib/area-do-cliente/sessao";
import { caminhoPublicoDaArea } from "@/lib/area-do-cliente/vocabulario";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  if (!(await dentroDoLimite(req, "google-retorno", 20))) return paginaSimples(429, "Muitas tentativas", "Espere um minuto e tente de novo.");
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org } = ctx;
  const area = caminhoPublicoDaArea(org.slug, org.config.apelido);
  const falhou = (motivo: string) => {
    logger.warn("[area.google] entrada recusada", { organization_id: org.id, motivo });
    const r = irPara(area, { google: "erro" });
    r.cookies.delete(cookieDoNonce(org.slug));
    return r;
  };

  const app = appDoGoogleDaArea(env);
  if (!app) return irPara(area);
  // Cancelou no Google ou o Google recusou: o retorno vem sem `code` e cai no `!codigo` abaixo.
  const busca = req.nextUrl.searchParams;
  const agora = new Date();
  const estadoValido = verificarEstado(busca.get("state"), {
    segredo: env.INTERNAL_SECRET,
    agora,
    slug: org.slug,
    nonceDoCookie: req.cookies.get(cookieDoNonce(org.slug))?.value,
  });
  const codigo = busca.get("code");
  if (!estadoValido || !codigo) return falhou(codigo ? "state inválido, vencido ou de outro navegador" : "sem code: cancelou ou o Google recusou");

  const redirectUri = `${origemPublicaDaArea(req, org.config.dominio)}${caminhoDoRetorno(org.slug)}`;
  const troca = await trocarCodigoPeloEmail(app, { codigo, redirectUri, agora });
  if (!troca.ok) return falhou(troca.motivo);
  const { email, nome } = troca.identidade;

  const { data: existente } = await admin
    .from("contacts")
    .select("id")
    .eq("organization_id", org.id)
    .eq("email_normalized", email)
    .is("is_merged_into", null)
    .maybeSingle();
  let contactId = (existente as { id: string } | null)?.id ?? null;
  let como: "ficha_existente" | "vinculou_ao_link" | "conta_nova" = "ficha_existente";

  if (!contactId && ctx.sessao) {
    // Quem entrou pelo link pessoal (a ficha do WhatsApp) e ainda não tem e-mail ganha o do Google.
    const { data: vinculado } = await admin
      .from("contacts")
      .update({ email })
      .eq("organization_id", org.id)
      .eq("id", ctx.sessao.contactId)
      .is("email", null)
      .select("id");
    if (vinculado && vinculado.length > 0) {
      contactId = ctx.sessao.contactId;
      como = "vinculou_ao_link";
    }
  }
  if (!contactId) {
    const { data: novo, error } = await admin
      .from("contacts")
      .insert({
        organization_id: org.id,
        name: nome ?? email.split("@")[0],
        email,
        source: "site",
        source_metadata: { origem: "area_google" },
      })
      .select("id")
      .single();
    if (error || !novo) return falhou(`ficha não criada: ${error?.message ?? "sem linha"}`.slice(0, 160));
    contactId = (novo as { id: string }).id;
    como = "conta_nova";
  }

  const sessao = await criarSessao(admin, org, contactId, "google");
  await registrarEvento(admin, {
    organizationId: org.id,
    contactId,
    tipo: "entrou",
    sessaoId: sessao.sessaoId,
    props: { origem: "google", como },
  });
  logger.info("[area.google] entrou", { organization_id: org.id, como });
  const resposta: NextResponse = irPara(area);
  resposta.cookies.set(nomeDoCookieDaArea(org.slug), sessao.token, opcoesDoCookie(sessao.expira));
  resposta.cookies.delete(cookieDoNonce(org.slug));
  return resposta;
}
