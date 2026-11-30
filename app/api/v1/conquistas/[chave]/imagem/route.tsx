/**
 * GET /api/v1/conquistas/[chave]/imagem?formato=stories|certificado — a arte de uma placa JÁ conquistada pela
 * organização de quem pede: Stories em 1080×1920 e certificado em A4 deitado (1754×1240). Placa que a
 * organização ainda não conquistou é 404: a arte não sai antes do marco.
 */
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { tagDeIdioma } from "@/lib/i18n/datas";
import { lerTrilhaDaOrganizacao } from "@/lib/conquistas/ler";
import { nivelPorChave, type Nivel } from "@/lib/conquistas/niveis";
import { lerFusoDaOrganizacao } from "@/lib/resultado/periodo";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ chave: string }> };

const MOLDURA: Record<Nivel["material"]["moldura"], string> = {
  preta: "linear-gradient(145deg,#3a3940,#111015 48%,#2a2930 70%,#0c0b0f)",
  dourada: "linear-gradient(145deg,#f6e3a0,#a27a26 38%,#eccd74 58%,#7d5b16 82%,#c9a24a)",
  prateada: "linear-gradient(145deg,#f4f6f9,#8c95a2 40%,#e3e7ec 58%,#68707c 84%,#b8bfc8)",
  rose: "linear-gradient(145deg,#f4d3c6,#8e5546 40%,#e8b7a4 58%,#6b3a2f 84%,#c48b78)",
};

/** A placa emoldurada, desenhada em caixas: a imagem não tem o CSS da tela. `u` é a unidade (px por em). */
function Peca({ nivel, marca, data, u }: { nivel: Nivel; marca: string; data: string; u: number }) {
  const m = nivel.material;
  return (
    <div style={{ display: "flex", padding: 1.5 * u, borderRadius: 0.35 * u, background: MOLDURA[m.moldura], boxShadow: `0 ${2 * u}px ${4 * u}px rgba(0,0,0,.55)` }}>
      <div style={{ display: "flex", padding: `${2.2 * u}px ${2 * u}px`, background: m.veludo }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: 22 * u,
            padding: `${2 * u}px ${1.4 * u}px ${1.6 * u}px`,
            borderRadius: 0.25 * u,
            color: m.tinta,
            background: `linear-gradient(135deg, ${m.m2} 0%, ${m.m1} 38%, ${m.m0} 52%, ${m.m1} 70%, ${m.m2} 100%)`,
          }}
        >
          <div style={{ fontSize: 1.25 * u, letterSpacing: 0.42 * u, fontWeight: 700 }}>ACASSIA</div>
          <div style={{ width: "60%", height: 0.08 * u, margin: `${1.1 * u}px 0`, background: m.tinta, opacity: 0.45 }} />
          <div style={{ fontSize: 0.8 * u, letterSpacing: 0.3 * u }}>{nivel.nome.toUpperCase()}</div>
          <div style={{ fontSize: 3.1 * u, fontWeight: 700, lineHeight: 1.05, margin: `${0.2 * u}px 0` }}>{nivel.gravado}</div>
          <div style={{ fontSize: 0.8 * u, letterSpacing: 0.3 * u }}>{nivel.legenda}</div>
          <div style={{ width: "60%", height: 0.08 * u, margin: `${1.1 * u}px 0`, background: m.tinta, opacity: 0.45 }} />
          <div style={{ fontSize: 0.6 * u, letterSpacing: 0.3 * u }}>CONCEDIDA A</div>
          <div style={{ fontSize: 1.7 * u, fontStyle: "italic", marginTop: 0.2 * u, textAlign: "center" }}>{marca}</div>
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", marginTop: 1.4 * u, fontSize: 0.62 * u, letterSpacing: 0.16 * u, opacity: 0.85 }}>
            <span>{data.replaceAll("/", " · ")}</span>
            <span>ACASSIA.TECH</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org) return new Response("organização ativa não encontrada", { status: 401 });
  const { chave } = await params;
  const nivel = nivelPorChave(chave);
  if (!nivel) return new Response("placa desconhecida", { status: 404 });

  // ⚠️ Service-role: a organização é SEMPRE a da sessão.
  const admin = createAdminClient();
  const [trilha, fuso] = await Promise.all([lerTrilhaDaOrganizacao(admin, org.orgId), lerFusoDaOrganizacao(admin, org.orgId)]);
  const em = trilha.degraus.find((d) => d.chave === chave)?.conquistadoEm;
  if (!em) return new Response("placa ainda não conquistada", { status: 404 });
  const data = new Intl.DateTimeFormat(tagDeIdioma(user.idioma), { timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(em));
  const marca = org.name;
  const m = nivel.material;
  const fraseDoMarco = nivel.chave === "primeira-palavra" ? "A primeira venda a gente nunca esquece." : `${nivel.marco} em vendas.`;

  if (new URL(req.url).searchParams.get("formato") === "certificado") {
    const texto =
      nivel.chave === "primeira-palavra"
        ? "fez a sua primeira venda com o AcassIA e conquistou a placa Primeira Palavra."
        : `ultrapassou ${nivel.marco} em vendas com o AcassIA e conquistou a placa ${nivel.nome}.`;
    return new ImageResponse(
      (
        <div style={{ display: "flex", width: "100%", height: "100%", padding: 48, background: "#fbf8f0", color: "#2a2418" }}>
          <div style={{ display: "flex", flex: 1, padding: 14, border: "3px solid #b49a5c" }}>
            <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", border: "1.5px solid #b49a5c", padding: 60 }}>
              <div style={{ fontSize: 30, letterSpacing: 14, color: "#8a7340" }}>ACASSIA</div>
              <div style={{ marginTop: 24, fontSize: 62, fontWeight: 700, letterSpacing: 4 }}>CERTIFICADO DE CONQUISTA</div>
              <div style={{ marginTop: 40, fontSize: 30, color: "#6b604a" }}>Certificamos que a marca</div>
              <div style={{ marginTop: 14, fontSize: 92, fontStyle: "italic", textAlign: "center" }}>{marca}</div>
              <div style={{ marginTop: 18, maxWidth: 1100, fontSize: 32, color: "#6b604a", textAlign: "center", lineHeight: 1.4 }}>{texto}</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", width: "100%", marginTop: 70, fontSize: 26, color: "#6b604a" }}>
                <span>{data}</span>
                <div style={{ display: "flex", padding: "10px 26px", borderRadius: 8, color: m.tinta, background: `linear-gradient(135deg, ${m.m2}, ${m.m1} 45%, ${m.m0} 60%, ${m.m2})`, letterSpacing: 6 }}>
                  {`${nivel.nome} · ${nivel.marco}`.toUpperCase()}
                </div>
                <span style={{ borderTop: "2px solid #b49a5c", paddingTop: 8, fontStyle: "italic", color: "#2a2418" }}>Equipe AcassIA</span>
              </div>
            </div>
          </div>
        </div>
      ),
      { width: 1754, height: 1240 },
    );
  }

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          padding: "140px 80px 120px",
          color: "#f3f1ea",
          background: `radial-gradient(80% 50% at 50% 38%, ${m.luz}, transparent 70%), linear-gradient(180deg, #1a1920, #0b0a0e)`,
        }}
      >
        <div style={{ fontSize: 34, letterSpacing: 12, color: "#cfcabd" }}>{marca.toUpperCase()}</div>
        <Peca nivel={nivel} marca={marca} data={data} u={28} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: 64, fontWeight: 700, textAlign: "center", lineHeight: 1.15 }}>{fraseDoMarco}</div>
          <div style={{ marginTop: 22, fontSize: 26, letterSpacing: 8, color: "#a8a499" }}>ACASSIA.TECH</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920 },
  );
}
