import type { Metadata } from "next";

import { EstudioDeCriativos } from "./_client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Estúdio de criativos" };

export default function CriativosPage() {
  // Auth e organização já vêm garantidas pelo layout de /app; a geração passa pela API, que confere o papel.
  return <EstudioDeCriativos />;
}
