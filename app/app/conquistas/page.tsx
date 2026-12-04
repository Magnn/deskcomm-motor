import type { Metadata } from "next";
import localFont from "next/font/local";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { tagDeIdioma } from "@/lib/i18n/datas";
import { lerTrilhaDaOrganizacao } from "@/lib/conquistas/ler";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

import { ConquistasClient } from "./_components/ConquistasClient";
import "./conquistas.css";

// As letras da gravação: só esta tela as carrega.
// As fontes moram em app/fontes (latin, .woff2 do Google Fonts): o build não as busca na rede. Em 04/12/2026 a
// busca no Google falhou na construção da imagem várias vezes e segurou o deploy.
const cinzel = localFont({ src: "../../fontes/cinzel.woff2", weight: "600 700", variable: "--font-cinzel", display: "swap" });
const cormorant = localFont({ src: "../../fontes/cormorant-italico-600.woff2", weight: "600", style: "italic", variable: "--font-cormorant", display: "swap" });

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Conquistas",
  description: "As placas AcassIA: cada degrau do faturamento acumulado da sua marca.",
};

export default async function ConquistasPage() {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org) redirect("/app");

  const admin = createAdminClient();
  const [trilha, fuso] = await Promise.all([lerTrilhaDaOrganizacao(admin, org.orgId), lerFusoDaOrganizacao(admin, org.orgId)]);
  const data = new Intl.DateTimeFormat(tagDeIdioma(user.idioma), { timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric" });

  return (
    <div className={`${cinzel.variable} ${cormorant.variable}`}>
      <ConquistasClient
        orgId={org.orgId}
        marca={org.name}
        totalCentavos={trilha.totalCentavos}
        proxima={trilha.proxima}
        posicao={trilha.posicao}
        datas={Object.fromEntries(trilha.degraus.map((d) => [d.chave, d.conquistadoEm ? data.format(new Date(d.conquistadoEm)) : null]))}
      />
    </div>
  );
}
