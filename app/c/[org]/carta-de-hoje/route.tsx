/**
 * GET /c/[org]/carta-de-hoje — a carta do dia dela em imagem (1080×1350, o formato do Status do WhatsApp), para
 * compartilhar. Só com a sessão da área: a carta é a DELA (`cartaDoDia`, por pessoa e dia). Nada pessoal na imagem
 * além do primeiro nome; o rodapé leva o endereço da área — é o convite que o Status leva adiante (o laço do Co-Star).
 */
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

import { cartaDoDia, MENSAGEM_DO_DIA } from "@/lib/area-do-cliente/carta-do-dia";
import { COR_PADRAO_DA_AREA } from "@/lib/area-do-cliente/config";
import { diaNoFuso, fotoDaCarta, primeiroNome } from "@/lib/area-do-cliente/dados";
import { NAO_ENCONTRADA, contextoDaArea, origemPublicaDaArea } from "@/lib/area-do-cliente/http";
import { caminhoPublicoDaArea } from "@/lib/area-do-cliente/vocabulario";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import { traduzirNaArea } from "@/lib/i18n/area";
import { idiomaDaArea } from "@/lib/i18n/area-servidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ org: string }> };

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  const ctx = await contextoDaArea(req, slug);
  if (!ctx) return NAO_ENCONTRADA();
  const { admin, org, sessao } = ctx;
  if (!sessao) return new Response("entre na sua área", { status: 401 });
  if (!org.config.carta_do_dia) return NAO_ENCONTRADA();

  const idioma = await idiomaDaArea();
  const t = (texto: string) => traduzirNaArea(texto, idioma);
  const carta = cartaDoDia(sessao.contactId, diaNoFuso(new Date().toISOString(), org.fuso));
  // ⚠️ Filtro de organização em toda consulta: o client é service-role.
  const [contatoR, foto] = await Promise.all([
    admin.from("contacts").select("name, display_name").eq("id", sessao.contactId).eq("organization_id", org.id).maybeSingle(),
    fotoDaCarta(admin, org.id, carta.id).catch(() => null),
  ]);
  const nome = primeiroNome(nomeDoContato(contatoR.data as { name: string | null; display_name: string | null } | null));
  const cor = org.config.cor || COR_PADRAO_DA_AREA;
  const titulo = org.config.titulo || org.nome;
  const endereco = `${origemPublicaDaArea(req, org.config.dominio)}${caminhoPublicoDaArea(org.slug, org.config.apelido)}`.replace(/^https?:\/\//, "");
  const cabecalho = nome ? `${t("A carta de hoje de")} ${nome}` : t("A minha carta de hoje");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "90px 90px 80px",
          background: "linear-gradient(170deg, #2a1f4d 0%, #1a1214 62%, #120d24 100%)",
          color: "#f6f0e4",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: 30, letterSpacing: 8, color: "#c9a54e", textTransform: "uppercase" }}>{titulo}</div>
          <div style={{ marginTop: 26, fontSize: 50, color: "#d8cbb5", textAlign: "center" }}>{cabecalho}</div>
        </div>

        {foto ? (
          // eslint-disable-next-line @next/next/no-img-element -- imagem dentro do gerador, não da página
          <img src={foto} alt="" width={380} height={600} style={{ borderRadius: 28, objectFit: "cover", boxShadow: `0 0 80px ${cor}88` }} />
        ) : (
          <div
            style={{
              width: 380,
              height: 600,
              borderRadius: 28,
              border: "3px solid #c9a54e",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: `radial-gradient(circle, ${cor}55 0%, rgba(26,18,20,0) 70%)`,
              fontSize: 150,
              color: "#e2c47a",
            }}
          >
            ✦
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: 72, color: "#f0dca8" }}>{t(carta.nome)}</div>
          <div style={{ marginTop: 18, fontSize: 36, lineHeight: 1.35, textAlign: "center", color: "#ece4f7", maxWidth: 880 }}>
            {t(MENSAGEM_DO_DIA[carta.id] ?? "")}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 28, color: "#bfb09c" }}>
          <span>{t("Tire a sua em")}</span>
          <span style={{ marginTop: 6, fontSize: 32, color: "#f0dca8" }}>{endereco}</span>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, headers: { "cache-control": "private, no-store" } },
  );
}
