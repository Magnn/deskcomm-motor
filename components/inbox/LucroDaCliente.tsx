"use client";
/**
 * LUCRO COM ELA, no resumo da cliente: faturamento − custo de trazê-la (o custo por lead do anúncio dela,
 * estimado) − IA. Dados de `GET /contacts/[id]/custo-e-lucro`, que é de gerente para cima: para quem atende a
 * rota recusa e este bloco simplesmente não aparece.
 */
import { useQuery } from "@tanstack/react-query";

import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { cn } from "@/lib/utils";

interface CustoELucro {
  faturamento_cents: number;
  aquisicao: {
    anuncio_id: string;
    de: string;
    ate: string;
    gasto_cents: number | null;
    moeda: string | null;
    leads: number;
    custo_por_lead_cents: number | null;
    motivo: "sem_conexao" | "sem_leitura" | null;
  } | null;
  lucro: { lucro_cents: number; incompleto: boolean; aquisicao_cents: number | null; ia_cents: number | null };
  cotacao: { reais: number; dia: string } | null;
}

const reais = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function LucroDaCliente({ contactId }: { contactId: string }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const q = useQuery({
    queryKey: ["custo-e-lucro", contactId],
    queryFn: () => apiClient.get<{ data: CustoELucro }>(`/api/v1/contacts/${contactId}/custo-e-lucro`),
    staleTime: 5 * 60_000,
    retry: false,
  });
  if (!q.data) return null;
  const r = q.data.data;
  const a = r.aquisicao;
  const dia = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(tag, { day: "2-digit", month: "2-digit" });
  const positivo = r.lucro.lucro_cents >= 0;

  return (
    <div data-testid="resumo-lucro" className={cn("rounded-md px-3 py-2", positivo ? "bg-accent-soft/60" : "bg-error-bg")}>
      <div className={cn("text-[11px] font-medium uppercase tracking-wide", positivo ? "text-accent" : "text-error")}>{t("Lucro com ela")}</div>
      <div className={cn("mt-0.5 font-mono text-xl font-semibold leading-tight", positivo ? "text-accent" : "text-error")}>
        {reais(r.lucro.lucro_cents)}
      </div>
      <div className="mt-1 space-y-0.5 text-xs text-text-muted">
        <div>
          {reais(r.faturamento_cents)} {t("faturado")}
          {" − "}
          {r.lucro.aquisicao_cents != null ? `${reais(r.lucro.aquisicao_cents)} ${t("de anúncio")}` : t("anúncio sem valor")}
          {" − "}
          {r.lucro.ia_cents != null ? `${reais(r.lucro.ia_cents)} ${t("de IA")}` : t("IA sem cotação")}
        </div>
        {a && a.custo_por_lead_cents != null && a.gasto_cents != null && (
          <div data-testid="resumo-aquisicao">
            {t("Custo do anúncio por lead")}: {reais(a.custo_por_lead_cents)}
            {a.moeda && a.moeda !== "BRL" ? ` (${a.moeda})` : ""} · {t("estimativa")}: {reais(a.gasto_cents)} ÷ {a.leads} {a.leads === 1 ? t("lead") : t("leads")}{" "}
            {t("de")} {dia(a.de)}–{dia(a.ate)}
          </div>
        )}
        {a?.motivo === "sem_conexao" && <div>{t("Sem conexão de leitura com a conta de anúncios: o custo do anúncio não foi lido.")}</div>}
        {a?.motivo === "sem_leitura" && <div>{t("A Meta não devolveu o gasto deste anúncio.")}</div>}
        {!a && <div>{t("Não veio de anúncio: sem custo de aquisição.")}</div>}
        {r.lucro.ia_cents != null && r.cotacao && r.lucro.ia_cents > 0 && (
          <div>
            {t("IA convertida pela PTAX de")} {dia(r.cotacao.dia)} (R$ {r.cotacao.reais.toFixed(2).replace(".", ",")})
          </div>
        )}
      </div>
    </div>
  );
}
