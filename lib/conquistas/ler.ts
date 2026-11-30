import type { SupabaseClient } from "@supabase/supabase-js";

import { lerTodasAsLinhas } from "@/lib/resultado/ler-todas-as-linhas";
import { lerVendasDoPagamento } from "@/lib/resultado/vendas-do-pagamento";

import { trilhaDeConquistas, type TrilhaDeConquistas, type VendaParaConquista } from "./niveis";

/**
 * A trilha da organização, desde sempre: a comanda finalizada e as cobranças do pagamento que continuam de
 * pé — a mesma soma do painel (`app/api/v1/dashboard/metrics`). ⚠️ O client é service-role: a organização
 * vem SEMPRE da sessão de quem chama.
 */
export async function lerTrilhaDaOrganizacao(admin: SupabaseClient, organizationId: string): Promise<TrilhaDeConquistas> {
  const [comanda, doPagamento] = await Promise.all([
    lerTodasAsLinhas<VendaParaConquista>((de, ate) =>
      admin
        .from("sales")
        .select("total_cents, created_at")
        .eq("organization_id", organizationId)
        .eq("status", "finalized")
        .order("created_at")
        .order("id")
        .range(de, ate),
    ),
    lerVendasDoPagamento(admin, organizationId, new Date(0), new Date()),
  ]);
  return trilhaDeConquistas([...comanda, ...doPagamento]);
}
