/**
 * POST /api/v1/area/publica/[org]/manha/voz — a manhã do dia falada pela Cigana (18/12/2026).
 *
 * Mesmas portas da manhã (`../route.ts`): sessão da área, carta do dia ligada, o plano, o Círculo ou o teste da manhã.
 * Só fala a manhã JÁ escrita hoje (`area_manhas`): o áudio nunca dispara a escrita. O arquivo é guardado pela impressão
 * do texto, então ouvir de novo não sintetiza de novo (`manha-voz.ts`).
 */
import { NextResponse, type NextRequest } from "next/server";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { assinaturaAtiva, lerAssinatura } from "@/lib/area-do-cliente/circulo";
import { diaNoFuso } from "@/lib/area-do-cliente/dados";
import { NAO_ENCONTRADA, contextoDaArea } from "@/lib/area-do-cliente/http";
import { falaDaManha, manhaGravada, naProvaDaManha, temAManha } from "@/lib/area-do-cliente/manha";
import { vozDaManha } from "@/lib/area-do-cliente/manha-voz";
import { temPlanoSemanal } from "@/lib/area-do-cliente/plano-semanal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };
const ERRO = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function POST(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return ERRO(401, "unauthenticated", "Entre na sua área.");
  if (!org.config.carta_do_dia) return ERRO(404, "not_found", "A carta do dia não está disponível.");

  const agora = new Date();
  if (!naProvaDaManha(sessao.contactId)) {
    const [noPlano, validoAte] = await Promise.all([
      temPlanoSemanal(admin, org.id, sessao.contactId, agora),
      org.config.circulo?.ativo ? lerAssinatura(admin, org.id, sessao.contactId) : Promise.resolve(null),
    ]);
    if (!temAManha({ noPlano, noCirculo: assinaturaAtiva(validoAte, agora) })) return ERRO(403, "sem_plano", "A sua manhã vem com o plano.");
  }

  const limite = await checkRateLimit(`area:manha-voz:${sessao.contactId}`, 6, 600);
  if (!limite.allowed) return ERRO(429, "rate_limited", "Espere alguns minutos.");

  const { data } = await admin
    .from("area_manhas")
    .select("texto")
    .eq("organization_id", org.id)
    .eq("contact_id", sessao.contactId)
    .eq("dia", diaNoFuso(agora.toISOString(), org.fuso))
    .maybeSingle();
  const manha = manhaGravada((data as { texto: unknown } | null)?.texto);
  if (!manha) return ERRO(409, "sem_manha", "A sua manhã ainda não ficou pronta.");

  const url = await vozDaManha(admin, { organizationId: org.id, contactId: sessao.contactId, fala: falaDaManha(manha) });
  if (!url) return ERRO(503, "indisponivel", "A voz não ficou pronta agora. Tente de novo daqui a pouco.");
  return NextResponse.json({ data: { url } }, { headers: { "Cache-Control": "no-store" } });
}
