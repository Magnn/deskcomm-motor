"use client";

import { useState } from "react";

import { useDecidirProposta, type PilotoResposta } from "@/hooks/ads/useMetaAds";
import { useT } from "@/hooks/i18n/useT";
import { ApiError } from "@/lib/api/types";

/**
 * O COPILOTO NA TELA (fase 2 do piloto de tráfego): as propostas de hoje que mudam a conta, cada uma com Aprovar
 * (executa na Meta), Recusar (o motivo vira memória: a mesma proposta não volta por 7 dias) e, depois de executada,
 * Desfazer por 24 h. As regras moram em `lib/piloto/copiloto.ts` e em `/api/v1/ads/piloto/decisoes/[id]`.
 */

const EXECUTAVEIS = new Set(["subir_orcamento", "baixar_orcamento", "pausar_anuncio"]);
const ROTULO: Record<string, string> = {
  pausar_anuncio: "Pausar o anúncio",
  subir_orcamento: "Subir 20% o orçamento de",
  baixar_orcamento: "Baixar 20% o orçamento de",
};

type Decisao = PilotoResposta["decisoes"][number];

export function PropostasDoCopiloto({ decisoes, dia }: { decisoes: Decisao[]; dia: string }) {
  const t = useT();
  const decidir = useDecidirProposta();
  const [recusando, setRecusando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const deHoje = decisoes.filter((d) => d.dia === dia && EXECUTAVEIS.has(d.acao));
  const executadasRecentes = decisoes.filter((d) => d.pode_desfazer && d.dia !== dia);
  if (deHoje.length === 0 && executadasRecentes.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("Nenhuma proposta que mude a conta hoje.")}</p>;
  }

  const enviar = (e: { id: string; acao: "aprovar" | "recusar" | "desfazer"; motivo?: string }) => {
    setErro(null);
    decidir.mutate(e, {
      onSuccess: () => {
        setRecusando(null);
        setMotivo("");
      },
      onError: (err) => setErro(err instanceof ApiError ? err.message : t("Não foi possível concluir. Tente de novo.")),
    });
  };

  const estado = (d: Decisao) =>
    d.desfeita_em ? t("desfeita") : d.executada_em ? t("aprovada e feita na Meta") : d.recusada_em ? `${t("recusada")}${d.motivo_da_recusa ? ` — “${d.motivo_da_recusa}”` : ""}` : null;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{t("Propostas de hoje — só mudam com a sua aprovação")}</p>
      {erro && <p role="alert" className="text-sm text-error-fg">{erro}</p>}
      <ul className="flex flex-col gap-2">
        {[...deHoje, ...executadasRecentes].map((d) => {
          const feito = estado(d);
          return (
            <li key={d.id} className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
              <span>
                <strong>{t(ROTULO[d.acao] ?? d.acao)}</strong> {d.objeto_nome}
              </span>
              <span className="text-xs text-muted-foreground">{d.motivo}</span>
              {d.erro_da_execucao && !d.executada_em && <span className="text-xs text-error-fg">{d.erro_da_execucao}</span>}
              {feito && <em className="text-xs">{feito}</em>}
              <div className="flex flex-wrap items-center gap-2">
                {!d.executada_em && !d.recusada_em && d.dia === dia && recusando !== d.id && (
                  <>
                    <button
                      type="button"
                      className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50"
                      disabled={decidir.isPending}
                      onClick={() => enviar({ id: d.id, acao: "aprovar" })}
                    >
                      {t("Aprovar e fazer")}
                    </button>
                    <button type="button" className="rounded-md border px-3 py-1 text-xs" disabled={decidir.isPending} onClick={() => setRecusando(d.id)}>
                      {t("Recusar")}
                    </button>
                  </>
                )}
                {recusando === d.id && (
                  <form
                    className="flex flex-wrap items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      enviar({ id: d.id, acao: "recusar", motivo: motivo.trim() || undefined });
                    }}
                  >
                    <label className="sr-only" htmlFor={`motivo-${d.id}`}>{t("Por que recusa?")}</label>
                    <input
                      id={`motivo-${d.id}`}
                      className="min-w-56 rounded-md border px-2 py-1 text-xs"
                      maxLength={300}
                      placeholder={t("Por que recusa? (o piloto lembra por 7 dias)")}
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                    />
                    <button type="submit" className="rounded-md border px-3 py-1 text-xs" disabled={decidir.isPending}>
                      {t("Confirmar recusa")}
                    </button>
                    <button type="button" className="text-xs underline" onClick={() => setRecusando(null)}>
                      {t("Cancelar")}
                    </button>
                  </form>
                )}
                {d.pode_desfazer && (
                  <button type="button" className="rounded-md border px-3 py-1 text-xs" disabled={decidir.isPending} onClick={() => enviar({ id: d.id, acao: "desfazer" })}>
                    {t("Desfazer")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
