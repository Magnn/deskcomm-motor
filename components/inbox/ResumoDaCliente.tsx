"use client";
/**
 * O RESUMO DA CLIENTE no painel da conversa (pedido do dono em 07/12/2026): a temperatura do lead, quanto ela já
 * deixou, a entrada (a primeira compra), os dias em que ela compra e a próxima oferta pela regra da oferta proativa.
 * Dados de `GET /api/v1/contacts/[id]/resumo-da-cliente`; só leitura.
 */
import { useQuery } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";

interface Compra {
  produto: string | null;
  valor_cents: number;
  em: string;
}

interface Resumo {
  temperatura: { faixa: string; probabilidade: number | null; motivo: string | null } | null;
  cliente_desde: string;
  faturamento_cents: number;
  compras: number;
  entrada: Compra | null;
  ultima: Compra | null;
  dias_desde_a_ultima: number | null;
  dias_da_semana: { dia: number; compras: number }[];
  intervalo_medio_dias: number | null;
  sugestao:
    | { produto: string; preco_cents: number | null; passo_menor: boolean; ja_ouviu: boolean }
    | { produto: null; porque: string }
    | null;
}

const reais = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

function corDaFaixa(faixa: string): "error" | "warning" | "info" | "neutral" {
  if (faixa === "quente") return "error";
  if (faixa === "morno") return "warning";
  if (faixa === "frio") return "info";
  return "neutral";
}

function Linha({ rotulo, children, testId }: { rotulo: string; children: React.ReactNode; testId: string }) {
  return (
    <div className="space-y-0.5" data-testid={testId}>
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{rotulo}</div>
      <div className="text-sm text-text">{children}</div>
    </div>
  );
}

export function ResumoDaCliente({ contactId }: { contactId: string }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const q = useQuery({
    queryKey: ["resumo-da-cliente", contactId],
    queryFn: () => apiClient.get<{ data: Resumo }>(`/api/v1/contacts/${contactId}/resumo-da-cliente`),
    staleTime: 60_000,
  });
  const data = (iso: string) => new Date(iso).toLocaleDateString(tag, { day: "2-digit", month: "2-digit", year: "2-digit" });
  const diaDaSemana = (d: number) => new Date(2026, 10, 1 + d).toLocaleDateString(tag, { weekday: "short" });
  const faixas: Record<string, string> = { quente: t("Quente"), morno: t("Morno"), frio: t("Frio") };
  const porques: Record<string, string> = {
    recusou_ou_fragil: t("Não oferecer agora: ela recusou ou está num momento difícil."),
    em_pausa: t("Em pausa depois de uma recusa ou de falta de dinheiro."),
    nenhuma_cabe: t("Nenhuma oferta do catálogo cabe nela agora."),
    sem_oferta_proativa: t("A oferta proativa está desligada no agente."),
    sem_conversa: t("Sem conversa para ler."),
  };

  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.isError || !q.data) {
    return (
      <Card className="p-3 text-xs text-muted-foreground" data-testid="resumo-da-cliente-erro">
        {t("Não consegui ler o resumo da cliente.")}{" "}
        <button type="button" className="underline" onClick={() => void q.refetch()}>
          {t("Tentar de novo")}
        </button>
      </Card>
    );
  }
  const r = q.data.data;
  const s = r.sugestao;

  return (
    <section data-testid="resumo-da-cliente">
      <h3 className="text-xs font-semibold text-text">{t("Resumo da cliente")}</h3>
      <Card className="mt-2 space-y-3 p-3">
        <Linha rotulo={t("Temperatura")} testId="resumo-temperatura">
          {r.temperatura ? (
            <span className="flex items-center gap-2" title={r.temperatura.motivo ?? undefined}>
              <Badge variant={corDaFaixa(r.temperatura.faixa)}>{faixas[r.temperatura.faixa] ?? r.temperatura.faixa}</Badge>
              {r.temperatura.probabilidade != null ? (
                <span className="text-xs text-muted-foreground">
                  {Math.round(r.temperatura.probabilidade)}% {t("de chance de comprar")}
                </span>
              ) : null}
            </span>
          ) : (
            <span className="text-muted-foreground">{t("Ainda sem nota")}</span>
          )}
        </Linha>

        <Linha rotulo={t("Faturamento total")} testId="resumo-faturamento">
          <span className="font-semibold">{reais(r.faturamento_cents)}</span>{" "}
          <span className="text-xs text-muted-foreground">
            · {r.compras} {r.compras === 1 ? t("compra") : t("compras")}
          </span>
        </Linha>

        <Linha rotulo={t("Entrada")} testId="resumo-entrada">
          {r.entrada ? (
            <>
              {r.entrada.produto ?? t("Compra")} · {reais(r.entrada.valor_cents)}{" "}
              <span className="text-xs text-muted-foreground">{t("em")} {data(r.entrada.em)}</span>
            </>
          ) : (
            <span className="text-muted-foreground">{t("Ainda não comprou")}</span>
          )}
          <div className="text-xs text-muted-foreground">
            {t("Cliente desde")} {data(r.cliente_desde)}
          </div>
        </Linha>

        <Linha rotulo={t("Dias que ela compra")} testId="resumo-dias">
          {r.compras === 0 ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <>
              <div className="capitalize">
                {r.dias_da_semana.map((d) => `${diaDaSemana(d.dia)} (${d.compras})`).join(", ")}
              </div>
              <div className="text-xs text-muted-foreground">
                {r.dias_desde_a_ultima === 0
                  ? t("Última compra hoje")
                  : `${t("Última compra há")} ${r.dias_desde_a_ultima} ${r.dias_desde_a_ultima === 1 ? t("dia") : t("dias")}`}
                {r.intervalo_medio_dias != null ? ` · ${t("compra a cada")} ~${r.intervalo_medio_dias} ${t("dias")}` : ""}
              </div>
            </>
          )}
        </Linha>

        <Linha rotulo={t("Sugestão de oferta")} testId="resumo-sugestao">
          {s === null ? (
            <span className="text-muted-foreground">{t("Não consegui calcular agora.")}</span>
          ) : s.produto ? (
            <>
              <span className="font-medium">{s.produto}</span>
              {s.preco_cents != null ? ` · ${reais(s.preco_cents)}` : ""}
              <div className="text-xs text-muted-foreground">
                {s.passo_menor ? t("Passo menor: ela falou de dinheiro.") : s.ja_ouviu ? t("Ela já ouviu esta oferta antes.") : t("Ela ainda não ouviu esta oferta.")}
              </div>
            </>
          ) : (
            <span className="text-muted-foreground">{"porque" in s ? (porques[s.porque] ?? s.porque) : null}</span>
          )}
        </Linha>
      </Card>
    </section>
  );
}
