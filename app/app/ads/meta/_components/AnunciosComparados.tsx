"use client";

import { useT } from "@/hooks/i18n/useT";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import type { AnunciosComparadosResposta } from "@/hooks/ads/useMetaAds";
import type { Janela, Sugestao } from "@/lib/anuncio/comparacao-por-anuncio";

/**
 * CADA ANÚNCIO: O PERÍODO TODO × OS ÚLTIMOS 14 DIAS. Retorno real nas duas janelas, o que a Meta diz
 * ao lado, e a sugestão. A regra mora em `lib/anuncio/comparacao-por-anuncio.ts`.
 */

const SUGESTAO: Record<Sugestao, { texto: string; explicacao: string; classe: string }> = {
  manter: { texto: "Manter", explicacao: "Volta R$ 2 ou mais a cada R$ 1 nos últimos 14 dias.", classe: "bg-success-bg text-success-fg" },
  observar: { texto: "Observar", explicacao: "Paga o anúncio, mas com pouca sobra nos últimos 14 dias.", classe: "bg-warning-bg text-warning-fg" },
  caindo: { texto: "Caindo", explicacao: "Era bom no período todo e piorou nos últimos 14 dias: troque o criativo ou dê uma pausa.", classe: "bg-warning-bg text-warning-fg" },
  pausar: { texto: "Pausar", explicacao: "Fraco no período todo e nos últimos 14 dias.", classe: "bg-error-bg text-error-fg" },
  pouco_dado: { texto: "Pouco dado", explicacao: "Gastou menos de R$ 50 e não vendeu nos últimos 14 dias.", classe: "bg-muted text-muted-foreground" },
};

export function AnunciosComparados({ dados, moeda }: { dados: AnunciosComparadosResposta; moeda: string }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const dinheiro = (cents: number) => (cents / 100).toLocaleString(tag, { style: "currency", currency: moeda, maximumFractionDigits: 0 });
  const vezes = (r: number | null) => (r === null ? "—" : `${r.toLocaleString(tag, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}×`);
  const dia = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(tag, { day: "2-digit", month: "2-digit" });

  const Celula = ({ j }: { j: Janela }) => (
    <div className="flex flex-col items-end gap-0.5 tabular-nums">
      <span className="text-base font-bold">{vezes(j.retorno)}</span>
      <span className="text-xs text-muted-foreground">
        {dinheiro(j.gastoCents)} → {dinheiro(j.receitaCents)} · {j.compradores} {t("compradoras")}
      </span>
      <span className="text-xs text-muted-foreground" title={t("Valor de compra que a Meta atribuiu ao anúncio, dividido pelo gasto")}>
        {t("Meta diz")} {vezes(j.retornoNaPlataforma)}
      </span>
    </div>
  );

  if (dados.anuncios.length === 0) return null;
  // Os de "pouco dado" (às vezes dezenas, de centavos) ficam recolhidos: não pedem decisão.
  const decididos = dados.anuncios.filter((a) => a.sugestao !== "pouco_dado");
  const poucoDado = dados.anuncios.filter((a) => a.sugestao === "pouco_dado");

  return (
    <section aria-labelledby="anuncios-comparados" className="flex flex-col gap-3 rounded-xl border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="anuncios-comparados" className="text-base font-bold">{t("Cada anúncio: o período todo × os últimos 14 dias")}</h2>
        <span className="text-sm text-muted-foreground">
          {t("Retorno real (vendas registradas ÷ gasto). Últimos 14 dias:")} {dia(dados.recente.from)}–{dia(dados.recente.to)}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-2 py-2 font-normal">{t("Anúncio")}</th>
              <th className="px-2 py-2 text-right font-normal">{t("Período todo")}</th>
              <th className="px-2 py-2 text-right font-normal">{t("Últimos 14 dias")}</th>
              <th className="px-2 py-2 font-normal">{t("Sugestão")}</th>
            </tr>
          </thead>
          <tbody>
            {decididos.map((a) => {
              const s = SUGESTAO[a.sugestao];
              const parado = a.veiculacao !== null && a.veiculacao !== "ACTIVE";
              return (
                <tr key={a.adId} className="border-t align-top">
                  <td className="px-2 py-3">
                    <p className="font-medium">{a.nome}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.campanha}
                      {parado ? ` · ${t("pausado")}` : ""}
                    </p>
                  </td>
                  <td className="px-2 py-3"><Celula j={a.total} /></td>
                  <td className="px-2 py-3"><Celula j={a.recente} /></td>
                  <td className="max-w-[260px] px-2 py-3">
                    <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${s.classe}`}>{t(s.texto)}</span>
                    <p className="mt-1 text-xs text-muted-foreground text-pretty">
                      {parado && (a.sugestao === "pausar" || a.sugestao === "caindo") ? t("Já está pausado.") : t(s.explicacao)}
                    </p>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {poucoDado.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {t("Mais {n} anúncios com pouco dado (gastaram menos de R$ 50 e não venderam)").replace("{n}", String(poucoDado.length))}
          </summary>
          <ul className="mt-2 flex flex-col gap-1">
            {poucoDado.map((a) => (
              <li key={a.adId} className="flex justify-between gap-3 text-xs text-muted-foreground">
                <span className="truncate">{a.nome} · {a.campanha}</span>
                <span className="shrink-0 tabular-nums">{dinheiro(a.recente.gastoCents)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="text-xs text-muted-foreground">
        {t("O retorno conta as vendas de quem entrou pelo anúncio na janela; venda sem registro (Pix não lido) fica de fora, então é um piso. Quando a Meta diz muito mais que o real, ela está creditando venda que não veio dali.")}
      </p>
    </section>
  );
}
