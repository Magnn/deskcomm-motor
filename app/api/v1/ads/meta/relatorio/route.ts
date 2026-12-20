/**
 * GET /api/v1/ads/meta/relatorio — o relatório de anúncios para BAIXAR.
 *
 * `saida=completo` devolve o PDF com a marca da organização (resumo e leitura, evolução, campanhas,
 * peças, anúncios, público e momento, vendas do atendimento). As outras saídas devolvem uma planilha
 * CSV de um recorte só (`campanhas`, `conjuntos`, `anuncios`, `pecas`, `dias`, `publico`, `vendas`).
 *
 * Plataforma: as leituras de `lib/relatorios-de-anuncio/coleta.ts`, só as que a saída precisa.
 * Banco: `fn_resultado_por_anuncio` (vendas) e a linha da organização (razão social e CNPJ da capa).
 *
 * Read-only ⇒ sem audit. Piso `manager`, o mesmo das outras rotas de anúncio: são dados de verba da
 * empresa inteira.
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { assertDestinoResolvidoSeguro } from "@/lib/automation/outbound-ip";
import { assertSafeOutboundUrl } from "@/lib/automation/outbound-url";
import { baseDoStorage } from "@/lib/branding/logo";
import { marcaDaSaida } from "@/lib/branding/saida";
import { logger } from "@/lib/logger";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { coletar } from "@/lib/relatorios-de-anuncio/coleta";
import { montarRelatorio } from "@/lib/relatorios-de-anuncio/montar";
import { gerarPdfDoRelatorio, type MarcaDoRelatorio } from "@/lib/relatorios-de-anuncio/pdf";
import { montarPlanilha, TIPOS_DE_PLANILHA } from "@/lib/relatorios-de-anuncio/planilhas";
import { createAdminClient } from "@/lib/supabase/admin";

import { respostaDeFalha, respostaSemConexao } from "../_falha";

export const dynamic = "force-dynamic";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DIA_MS = 24 * 60 * 60 * 1000;
/** A Meta guarda insights por 37 meses; mais de um ano num relatório só não cabe numa leitura. */
const MAXIMO_DE_DIAS = 400;

const querySchema = z
  .object({
    account_id: z.string().regex(/^act_\d+$/, "conta no formato act_<id>"),
    from: z.string().regex(DATA, "data no formato AAAA-MM-DD"),
    to: z.string().regex(DATA, "data no formato AAAA-MM-DD"),
    saida: z.enum(["completo", ...TIPOS_DE_PLANILHA]),
    /** Percentual do imposto que a Meta cobra sobre a veiculação. Vírgula ou ponto. */
    imposto: z
      .string()
      .trim()
      .regex(/^\d{1,2}([.,]\d{1,2})?$/, "percentual entre 0 e 99,99")
      .transform((v) => Number(v.replace(",", ".")))
      .optional(),
    /** Para quem é o relatório: aparece na capa. */
    para: z.string().trim().max(80).optional(),
  })
  .refine((v) => v.from <= v.to, { message: "o início do período não pode ser depois do fim", path: ["from"] })
  .refine((v) => (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / DIA_MS < MAXIMO_DE_DIAS, {
    message: `período de no máximo ${MAXIMO_DE_DIAS} dias`,
    path: ["to"],
  });

const NOME_DA_LEITURA: Record<string, string> = {
  total: "total da conta",
  campanhas: "campanhas",
  conjuntos: "conjuntos",
  anuncios: "anúncios",
  dias: "dia a dia",
  horas: "hora do dia",
  idadeGenero: "idade e gênero",
  plataformas: "plataforma",
  criativos: "imagens das peças",
  funil: "vendas do atendimento",
};

function nomeDeArquivo(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120);
}

/**
 * O logo da organização como bytes PNG para o PDF. Do Storage da própria instalação, direto; de
 * qualquer outra URL, só depois das guardas anti-SSRF — a URL foi colada por alguém, e o servidor é
 * quem busca. Falha é ausência: a capa mostra o nome no lugar.
 */
async function logoParaPdf(url: string | null): Promise<MarcaDoRelatorio["logo"]> {
  if (!url) return null;
  try {
    const base = baseDoStorage().replace(/\/+$/, "");
    if (!(base && url.startsWith(`${base}/storage/v1/object/public/`))) {
      assertSafeOutboundUrl(url);
      await assertDestinoResolvidoSeguro(new URL(url).hostname);
    }
    const resposta = await fetch(url, { signal: AbortSignal.timeout(5_000), redirect: "error" });
    if (!resposta.ok) return null;
    const bytes = Buffer.from(await resposta.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) return null;
    return { data: await sharp(bytes).resize(600, 240, { fit: "inside", withoutEnlargement: true }).png().toBuffer(), format: "png" };
  } catch (erro) {
    logger.warn("[relatorio.anuncios] logo não lido; capa sai com o nome", { detalhe: erro instanceof Error ? erro.message : String(erro) });
    return null;
  }
}

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "ads_insights" });
  if (!authz.ok) return authz.response;
  const { org } = authz;

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return fail("validation_failed", "Parâmetros inválidos.", 422, { requestId, details: parsed.error.flatten() });
  }
  const { account_id: contaId, from: de, to: ate, saida, imposto, para } = parsed.data;

  const admin = createAdminClient();
  const credencial = await lerCredencialDeLeitura(admin, org.orgId, "meta_ads");
  if (!credencial.ok) return respostaSemConexao(credencial.motivo, { requestId });

  const coleta = await coletar({
    admin,
    organizationId: org.orgId,
    token: credencial.credencial.accessToken,
    contaId,
    de,
    ate,
    impostoPct: imposto ?? null,
    saida,
  });
  if (!coleta.ok) return respostaDeFalha(coleta.falha, coleta.detalhe ?? "", { requestId });

  const relatorio = montarRelatorio(coleta.entrada);
  const conta = nomeDeArquivo(relatorio.conta.nome ?? contaId);

  if (saida !== "completo") {
    const planilha = montarPlanilha(relatorio, saida);
    return new Response(planilha.conteudo, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${conta}_${planilha.nomeDoArquivo}"`,
        "cache-control": "no-store",
        "x-request-id": requestId,
      },
    });
  }

  const [marca, organizacao] = await Promise.all([
    marcaDaSaida(org.orgId),
    admin.from("organizations").select("legal_name, display_name, cnpj").eq("id", org.orgId).maybeSingle(),
  ]);
  const pdf = await gerarPdfDoRelatorio(
    relatorio,
    {
      nome: organizacao.data?.display_name ?? marca.nome,
      razaoSocial: organizacao.data?.legal_name ?? null,
      cnpj: organizacao.data?.cnpj ?? null,
      accent: marca.accent,
      logo: await logoParaPdf(marca.logoUrl),
    },
    coleta.imagens,
    { para: para || null, geradoEm: new Date(), ausentes: coleta.ausentes.map((a) => NOME_DA_LEITURA[a] ?? a) },
  );
  logger.info("[relatorio.anuncios] PDF gerado", {
    organization_id: org.orgId,
    request_id: requestId,
    dias: relatorio.dias,
    anuncios: relatorio.anuncios.length,
    pecas: relatorio.pecas.length,
    ausentes: coleta.ausentes,
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="relatorio_${conta}_${de}_a_${ate}.pdf"`,
      "cache-control": "no-store",
      "x-request-id": requestId,
    },
  });
}
