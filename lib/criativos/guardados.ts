/**
 * OS CRIATIVOS GUARDADOS (`public.criativos`, migration 0979): cada ângulo gerado ganha um código `CR-XXXXX`, que vai
 * no nome do anúncio criado na Meta. A receita volta pelo id do anúncio: o contato que chega por ele grava
 * `source_metadata.ad_id`, e o `revenue_ledger` dele desde a publicação é a receita do criativo. É esse número — não
 * clique nem marcação manual — que decide o vencedor seguinte (`fontes.ts` lê o mesmo par).
 */
import { randomInt } from "node:crypto";

import { lerTodasAsLinhas } from "@/lib/resultado/ler-todas-as-linhas";
import type { createAdminClient } from "@/lib/supabase/admin";
import { buscaEmLotes } from "@/lib/supabase/em-lotes";

import type { Angulo, Briefing } from "./gerar";

type Admin = ReturnType<typeof createAdminClient>;

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const novoCodigo = (): string => `CR-${Array.from({ length: 5 }, () => ALFABETO[randomInt(ALFABETO.length)]).join("")}`;

export async function guardarAngulos(
  admin: Admin,
  e: { organizationId: string; userId: string | null; briefing: Briefing; angulos: Angulo[] },
): Promise<{ id: string; codigo: string }[]> {
  const linhas = e.angulos.map((a) => ({
    organization_id: e.organizationId,
    codigo: novoCodigo(),
    briefing: e.briefing,
    angulo: a,
    bloqueios: a.fiscal.filter((x) => x.gravidade === "bloqueia").length,
    criado_por: e.userId,
  }));
  const { data, error } = await admin.from("criativos").insert(linhas).select("id, codigo");
  if (error) throw new Error(error.message);
  // A ordem do insert é a ordem dos ângulos; o código casa cada linha de volta.
  const porCodigo = new Map((data as { id: string; codigo: string }[]).map((d) => [d.codigo, d]));
  return linhas.map((l) => porCodigo.get(l.codigo)!);
}

export interface CriativoGuardado {
  id: string;
  codigo: string;
  nome: string;
  bloqueios: number;
  metaAdId: string | null;
  publicadoEm: string | null;
  createdAt: string;
  contatos: number;
  compradores: number;
  receitaCents: number;
}

interface Linha {
  id: string;
  codigo: string;
  angulo: { nome?: string };
  bloqueios: number;
  meta_ad_id: string | null;
  publicado_em: string | null;
  created_at: string;
}

/** Os criativos mais recentes, com o que cada anúncio publicado trouxe desde a publicação. */
export async function listarCriativos(admin: Admin, organizationId: string): Promise<CriativoGuardado[]> {
  const { data, error } = await admin
    .from("criativos")
    .select("id, codigo, angulo, bloqueios, meta_ad_id, publicado_em, created_at")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as Linha[];
  const publicados = linhas.filter((l) => l.meta_ad_id && l.publicado_em);
  const resultado = new Map<string, { contatos: number; compradores: number; receitaCents: number }>();
  if (publicados.length > 0) {
    const desde = publicados.map((l) => l.publicado_em!).sort()[0]!;
    // Paginado e com o erro lido: a REST corta em 1.000 linhas sem avisar (o `.limit(5000)` não
    // passava disso), e um anúncio que deu certo traz milhares de contatos.
    const contatos = await lerTodasAsLinhas<{ id: string; source_metadata: { ad_id?: string } }>((de, ate) =>
      admin
        .from("contacts")
        .select("id, source_metadata")
        .eq("organization_id", organizationId)
        .gte("created_at", desde)
        .in("source_metadata->>ad_id", publicados.map((l) => l.meta_ad_id!))
        .order("id", { ascending: true })
        .range(de, ate) as unknown as PromiseLike<{ data: { id: string; source_metadata: { ad_id?: string } }[] | null; error: { message: string } | null }>,
    );
    const anuncioDoContato = new Map(contatos.map((c) => [c.id, c.source_metadata.ad_id ?? ""]));
    for (const ad of anuncioDoContato.values()) {
      const r = resultado.get(ad) ?? { contatos: 0, compradores: 0, receitaCents: 0 };
      r.contatos += 1;
      resultado.set(ad, r);
    }
    if (anuncioDoContato.size > 0) {
      // Em lotes: milhares de contatos num `.in()` estouram o header (`em-lotes.ts`).
      const { data: vendas, error: erroVendas } = await buscaEmLotes<{ contact_id: string; amount_cents: number }>(
        [...anuncioDoContato.keys()],
        (lote) =>
          admin
            .from("revenue_ledger")
            .select("contact_id, amount_cents")
            .eq("organization_id", organizationId)
            .gt("amount_cents", 0)
            .gte("occurred_at", desde)
            .in("contact_id", lote),
      );
      if (erroVendas) throw new Error(erroVendas.message);
      const compradores = new Set<string>();
      for (const v of (vendas ?? []) as { contact_id: string; amount_cents: number }[]) {
        const ad = anuncioDoContato.get(v.contact_id);
        const r = ad ? resultado.get(ad) : undefined;
        if (!r) continue;
        r.receitaCents += v.amount_cents;
        if (!compradores.has(v.contact_id)) {
          compradores.add(v.contact_id);
          r.compradores += 1;
        }
      }
    }
  }
  return linhas.map((l) => {
    const r = (l.meta_ad_id && resultado.get(l.meta_ad_id)) || { contatos: 0, compradores: 0, receitaCents: 0 };
    return {
      id: l.id,
      codigo: l.codigo,
      nome: l.angulo?.nome ?? l.codigo,
      bloqueios: l.bloqueios,
      metaAdId: l.meta_ad_id,
      publicadoEm: l.publicado_em,
      createdAt: l.created_at,
      ...r,
    };
  });
}
