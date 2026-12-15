"use client";
/**
 * VENDER AGORA: um botão por oferta da tabela do agente. O clique pede à IA a mensagem que desperta o desejo
 * por aquela oferta, escrita a partir desta conversa, e o texto cai na caixa de revisão acima do campo de
 * mensagem — a atendente lê, ajusta e envia (decisão do dono em 15/12/2026: nada sai direto).
 *
 * Cada botão diz o preço, se é a oferta sugerida e quando ela já foi dita a esta pessoa — para não repetir.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { Sparkle, Star } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

interface Oferta {
  nome: string;
  preco_cents: number;
  quando: string | null;
  tipo: "produto" | "extra";
  ofertada_em: string | null;
}

const reais = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const chave = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function useOfertasParaVender(conversationId: string) {
  return useQuery({
    queryKey: ["ofertas-para-vender", conversationId],
    queryFn: () => apiClient.get<{ data: { ofertas: Oferta[] } }>(`/api/v1/conversations/${conversationId}/ofertas`),
    staleTime: 60_000,
  });
}

export function OfertasParaVender({
  conversationId,
  sugerida,
}: {
  conversationId: string;
  /** O produto da sugestão de oferta do resumo: ganha a estrela. */
  sugerida?: string | null;
}) {
  const t = useT();
  const qc = useQueryClient();
  const q = useOfertasParaVender(conversationId);
  const [escrevendo, setEscrevendo] = useState<string | null>(null);
  // O "há N dias" é contado a partir de quando o painel abriu: estável entre renderizações.
  const [agora] = useState(() => Date.now());
  const ofertas = q.data?.data.ofertas ?? [];

  async function escrever(nome: string) {
    setEscrevendo(nome);
    try {
      await apiClient.post(`/api/v1/conversations/${conversationId}/draft-reply`, { oferta: nome });
      await qc.invalidateQueries({ queryKey: ["reply-drafts", conversationId] });
      await qc.invalidateQueries({ queryKey: ["ofertas-para-vender", conversationId] });
      toast.success(t("Mensagem pronta na caixa de revisão, acima do campo de mensagem."));
    } catch (e) {
      showApiError(e);
    } finally {
      setEscrevendo(null);
    }
  }

  if (q.isLoading) return <div className="text-xs text-text-muted">{t("Carregando...")}</div>;
  if (ofertas.length === 0) {
    return <p className="text-xs text-text-muted">{t("O agente desta conversa não tem ofertas na tabela de preços.")}</p>;
  }

  const ordem = [...ofertas].sort((a, b) => Number(chave(b.nome) === chave(sugerida ?? "")) - Number(chave(a.nome) === chave(sugerida ?? "")));
  return (
    <div className="space-y-2" data-testid="ofertas-para-vender">
      <p className="text-xs text-text-muted">{t("Toque numa oferta: a IA escreve a mensagem de desejo e ela vai para você revisar antes de enviar.")}</p>
      <ul className="space-y-1.5">
        {ordem.map((o) => {
          const ehSugerida = chave(o.nome) === chave(sugerida ?? "");
          const dias = o.ofertada_em ? Math.max(0, Math.floor((agora - Date.parse(o.ofertada_em)) / 86_400_000)) : null;
          return (
            <li key={o.nome}>
              <button
                type="button"
                data-testid="oferta-botao"
                disabled={escrevendo !== null}
                onClick={() => void escrever(o.nome)}
                title={o.quando ?? undefined}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-60",
                  ehSugerida ? "border-accent/50 bg-accent-soft/50 hover:bg-accent-soft" : "border-border bg-surface hover:bg-surface-elevated",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                    ehSugerida ? "bg-accent text-accent-foreground" : "bg-accent-soft text-accent",
                  )}
                  aria-hidden
                >
                  {ehSugerida ? <Star size={14} weight="fill" /> : <Sparkle size={14} weight="fill" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text">{o.nome}</span>
                  <span className="block text-[11px] text-text-muted">
                    {escrevendo === o.nome
                      ? t("Escrevendo a mensagem…")
                      : ehSugerida
                        ? t("Sugerida para ela agora")
                        : dias === null
                          ? t("Ainda não ofertado a ela")
                          : dias === 0
                            ? t("Já falamos disso hoje")
                            : `${t("Já falamos disso há")} ${dias} ${dias === 1 ? t("dia") : t("dias")}`}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-sm font-semibold text-accent">{reais(o.preco_cents)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
