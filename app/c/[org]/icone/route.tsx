/**
 * O ÍCONE DO APP DA ÁREA — aba do navegador (`layout.tsx`) e tela de início do celular de quem instalou
 * a área (`manifest/route.ts`). Desenhado na hora: o selo de cera com a lua dentro (`_simbolo.tsx`) sobre o
 * verde da área. Legível em 16 px: sobra uma moeda vermelha com uma lua clara. A lua com estrela, que veio
 * antes, foi trocada por ser o símbolo do Islã e da bandeira da Turquia; por isso a lua do selo vem sozinha.
 *
 * Sem rede e sem arquivo: o logo da empresa é texto livre e buscá-lo aqui seria uma requisição de saída a
 * cada pedido. A cor da empresa não entra mais: a marca (20/12/2026) é a mesma para todo cliente da área.
 *
 * `?t=192` ou `?t=512` (padrão 512).
 */
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

import { orgDaArea } from "@/lib/area-do-cliente/sessao";
import { createAdminClient } from "@/lib/supabase/admin";

import { BORDA_DO_SELO, LUA_DO_SELO } from "../_simbolo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ org: string }> };

function Desenho({ lado }: { lado: number }) {
  return (
    <svg width={lado} height={lado} viewBox="0 0 200 200">
      <defs>
        <radialGradient id="cera" cx=".38" cy=".32" r=".8">
          <stop offset="0" stopColor="#c2463b" />
          <stop offset=".55" stopColor="#8e2a23" />
          <stop offset="1" stopColor="#5b1712" />
        </radialGradient>
      </defs>
      <rect width="200" height="200" fill="#0e3a30" />
      <g transform="translate(30 30) scale(.7)">
        <path d={BORDA_DO_SELO} fill="url(#cera)" />
        <circle cx="100" cy="102" r="60" fill="#8e2a23" stroke="#5b1712" strokeWidth="4" />
        <path d={LUA_DO_SELO} fill="#e7a08f" />
      </g>
    </svg>
  );
}

export async function GET(req: NextRequest, { params }: Ctx): Promise<Response> {
  const { org: slug } = await params;
  const org = await orgDaArea(createAdminClient(), slug);
  if (!org) return new Response("não encontrada", { status: 404 });
  const lado = req.nextUrl.searchParams.get("t") === "192" ? 192 : 512;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex" }}>
        <Desenho lado={lado} />
      </div>
    ),
    { width: lado, height: lado, headers: { "cache-control": "public, max-age=300, stale-while-revalidate=3600" } },
  );
}
