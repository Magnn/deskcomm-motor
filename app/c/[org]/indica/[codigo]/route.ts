/**
 * GET /c/[org]/indica/[codigo] — o link de indicação que a cliente manda para a amiga (`lib/area-do-cliente/indicacao.ts`).
 *
 * Abre o WhatsApp da empresa com "Oi! Vim pela indicação de <nome> (código X)". O número é escolhido NA HORA DO CLIQUE
 * (`whatsappVivoDaArea`): o link fica semanas no WhatsApp das amigas, e número de WhatsApp cai. Nada é gravado aqui —
 * a indicação conta quando a amiga escreve e paga (`fn_indicacao_premiar`, migration 0975).
 */
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import { NextResponse, type NextRequest } from "next/server";

import { NAO_ENCONTRADA, dentroDoLimite, paginaSimples } from "@/lib/area-do-cliente/http";
import { primeiroNome } from "@/lib/area-do-cliente/dados";
import { registrarEvento } from "@/lib/area-do-cliente/eventos";
import { FORMA_DO_CODIGO_DE_INDICACAO, linkDaIndicacao } from "@/lib/area-do-cliente/indicacao";
import { orgDaArea } from "@/lib/area-do-cliente/sessao";
import { whatsappVivoDaArea } from "@/lib/area-do-cliente/whatsapp-vivo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string; codigo: string }> };

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug, codigo: bruto } = await params;
  if (!(await dentroDoLimite(req, "indica", 60))) return paginaSimples(429, "Muitas tentativas", "Espere um minuto e tente de novo.");
  const codigo = bruto.toUpperCase();
  if (!FORMA_DO_CODIGO_DE_INDICACAO.test(codigo)) return NAO_ENCONTRADA();
  const admin = createAdminClient();
  const org = await orgDaArea(admin, slug);
  if (!org || !org.config.indicacao?.ativo) return NAO_ENCONTRADA();
  const { data } = await admin
    .from("contacts")
    .select("id, name, display_name")
    .eq("organization_id", org.id)
    .eq("custom_fields->>indicacao_codigo", codigo)
    .limit(1)
    .maybeSingle();
  if (!data) return NAO_ENCONTRADA();
  const contato = data as { id: string; name: string | null; display_name: string | null };
  const whatsapp = await whatsappVivoDaArea(admin, org.id, org.config.whatsapp);
  const link = linkDaIndicacao(whatsapp, primeiroNome(nomeDoContato(contato) ?? "") || null, codigo);
  if (!link) return paginaSimples(503, "WhatsApp indisponível", "O atendimento está sem número agora. Tente de novo mais tarde.");
  // O clique fica na linha do tempo de quem indicou (quem clicou ainda não é contato): mede o laço viral.
  await registrarEvento(admin, { organizationId: org.id, contactId: contato.id, tipo: "indicacao_clicada", ref: codigo });
  return NextResponse.redirect(link, 302);
}
