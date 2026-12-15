/**
 * O app instalado da área mora no endereço que a cliente usa (o apelido) e tem a cor da noite — não o slug
 * interno nem a cor de destaque. Com o escopo no slug, quem abria por /c/<apelido> saía do escopo e o app
 * instalado mostrava a barra do navegador.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/area-do-cliente/sessao", () => ({
  orgDaArea: async () => ({ slug: "magno", nome: "Arcanum", config: { titulo: "Meu Mistério", apelido: "cigana-esmeralda", cor: "#7c3aed" } }),
}));

import { GET } from "@/app/c/[org]/manifest/route";
import { COR_DA_BARRA_DA_AREA, COR_DO_FUNDO_DA_AREA } from "@/app/c/[org]/_tema";

describe("manifesto do app da área", () => {
  it("abre e mora no endereço público, mantendo a identidade de quem já instalou", async () => {
    const res = await GET(new Request("https://meumisterio.com/c/magno/manifest") as never, { params: Promise.resolve({ org: "magno" }) });
    const m = await res.json();
    expect(m.id).toBe("/c/magno");
    expect(m.start_url).toBe("/c/cigana-esmeralda?de=app");
    expect(m.scope).toBe("/c/cigana-esmeralda/");
    expect(m.theme_color).toBe(COR_DA_BARRA_DA_AREA);
    expect(m.background_color).toBe(COR_DO_FUNDO_DA_AREA);
  });
});
