import type { Metadata } from "next";

import { CalendarioDePosts } from "./_client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Calendário de posts" };

export default function PublicacoesPage() {
  // Auth e organização já vêm garantidas pelo layout de /app; os dados vêm pela API, que confere o papel.
  return <CalendarioDePosts />;
}
