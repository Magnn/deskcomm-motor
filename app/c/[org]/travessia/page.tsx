/**
 * /c/<org>/travessia — a primeira noite da Travessia: a Respiração da Estrela (`lib/area-do-cliente/estrela.ts`).
 * Só abre para quem a configuração deixa (`config.travessia`): para as outras é 404. Sem sessão, vai para a entrada.
 */
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { textosDaEstrela } from "@/lib/area-do-cliente/estrela";
import { lerMao, podeAbrirATravessia } from "@/lib/area-do-cliente/estrela-servidor";
import { nomeDoCookieDaArea, orgDaArea, sessaoDoCookie } from "@/lib/area-do-cliente/sessao";
import { caminhoPublicoDaArea } from "@/lib/area-do-cliente/vocabulario";
import { traduzirNaArea } from "@/lib/i18n/area";
import { idiomaDaArea } from "@/lib/i18n/area-servidor";
import { createAdminClient } from "@/lib/supabase/admin";

import { fontesDaArea } from "../_fonte";
import { RespiracaoDaEstrela } from "./_pratica";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "A Respiração da Estrela", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#120c09", colorScheme: "dark", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function PaginaDaTravessia({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const admin = createAdminClient();
  const org = await orgDaArea(admin, slug);
  if (!org) notFound();
  const area = caminhoPublicoDaArea(org.slug, org.config.apelido);
  const sessao = await sessaoDoCookie(admin, org, (await cookies()).get(nomeDoCookieDaArea(org.slug))?.value);
  if (!sessao) redirect(area);
  if (!podeAbrirATravessia(org.config, sessao.contactId)) notFound();
  const mao = await lerMao({ admin, org, contactId: sessao.contactId });
  const idioma = await idiomaDaArea();
  return (
    <div className={fontesDaArea.variable}>
      <RespiracaoDaEstrela slug={org.slug} area={area} mao={mao} tx={textosDaEstrela((s) => traduzirNaArea(s, idioma))} />
    </div>
  );
}
