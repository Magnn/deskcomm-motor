"use client";

import Link from "next/link";
import { useState } from "react";

import { useAlterarPiloto, usePilotoDeTrafego } from "@/hooks/ads/useMetaAds";
import { useT } from "@/hooks/i18n/useT";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";

/**
 * O PILOTO DE TRÁFEGO na tela de Meta Ads: ligar o modo sombra, a ficha do dia (o que ele faria, como
 * vem se saindo, o teste nos 60 dias), as decisões com o veredito dos 7 dias seguintes e as mudanças
 * da conta. A rotina e a regra moram em `app/api/v1/cron/piloto-de-trafego` e `lib/piloto/`.
 */

const ACAO: Record<string, string> = {
  pausar_anuncio: "Pausar anúncio",
  trocar_criativo: "Trocar criativo",
  subir_orcamento: "Subir 20% o orçamento",
  baixar_orcamento: "Baixar 20% o orçamento",
  avisar_campanha_boa_parada: "Campanha boa parada",
};

export function PilotoDeTrafego() {
  const t = useT();
  const tag = useTagDeIdioma();
  const piloto = usePilotoDeTrafego();
  const alterar = useAlterarPiloto();
  const [erro, setErro] = useState<string | null>(null);

  if (!piloto.data) return null;
  const p = piloto.data.data;
  const ligado = p.modo === "sombra";
  const quando = (iso: string) => new Date(iso).toLocaleString(tag, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const dia = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(tag, { day: "2-digit", month: "2-digit" });

  const mudar = (entrada: { modo?: "desligado" | "sombra"; carta?: boolean }) => {
    setErro(null);
    alterar.mutate(entrada, { onError: () => setErro(t("Só quem administra a organização pode mudar o piloto.")) });
  };

  const veredito = (d: (typeof p.decisoes)[number]) =>
    d.avaliada_em === null ? t("aguardando 7 dias") : d.acertou === null ? t("sem dado para julgar") : d.acertou ? t("se confirmou") : t("não se confirmou");

  return (
    <section aria-labelledby="piloto-de-trafego" className="flex flex-col gap-4 rounded-xl border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="piloto-de-trafego" className="text-base font-bold">{t("Piloto de tráfego")}</h2>
          <p className="text-sm text-muted-foreground text-pretty">
            {t("Modo sombra: lê a conta de hora em hora, lembra de cada mudança e diz todo dia o que faria — sem mexer em nada.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={ligado}
              disabled={alterar.isPending}
              onChange={(e) => mudar({ modo: e.target.checked ? "sombra" : "desligado" })}
            />
            {t("Modo sombra ligado")}
          </label>
          {ligado && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={p.carta} disabled={alterar.isPending} onChange={(e) => mudar({ carta: e.target.checked })} />
              {t("Carta diária no WhatsApp da equipe")}
            </label>
          )}
        </div>
      </div>
      {erro && <p role="alert" className="text-sm text-error-fg">{erro}</p>}

      {ligado && !p.ficha && (
        <p className="text-sm text-muted-foreground">{t("A primeira ficha sai a partir das 7 h do próximo dia.")}</p>
      )}

      {p.ficha && (
        <div className="flex flex-col gap-1">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {t("Ficha do dia")} {dia(p.ficha.dia)}
            {p.ficha.ficha.carta === "enviado" ? ` · ${t("carta enviada no WhatsApp")}` : ""}
          </p>
          <div className="whitespace-pre-line rounded-lg bg-muted/40 p-3 text-sm">{p.ficha.texto}</div>
          {p.carta && (p.ficha.ficha.carta === "sem_configuracao" || p.ficha.ficha.carta === "falhou") && (
            <p className="text-sm text-warning-fg">
              {t("A carta não saiu: falta o WhatsApp da equipe.")}{" "}
              <Link href="/app/ai/cases/avisos" className="underline">{t("Configurar o WhatsApp da equipe")}</Link>
            </p>
          )}
        </div>
      )}

      {p.decisoes.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t("Decisões e o que aconteceu depois")} ({p.decisoes.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {p.decisoes.map((d, i) => (
              <li key={`${d.dia}-${i}`} className="flex flex-col gap-0.5 border-t pt-2">
                <span>
                  <strong>{dia(d.dia)}</strong> · {t(ACAO[d.acao] ?? d.acao)} · {d.objeto_nome}
                </span>
                <span className="text-xs text-muted-foreground">
                  {d.motivo} — <em>{veredito(d)}</em>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {p.linha_do_tempo.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t("Linha do tempo da conta")} ({p.linha_do_tempo.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {p.linha_do_tempo.map((l, i) => (
              <li key={`${l.ocorrido_em}-${i}`} className="text-xs text-muted-foreground">
                {quando(l.ocorrido_em)} — {l.autor ?? "—"}
                {l.aplicativo ? ` (${l.aplicativo})` : ""}: {String(l.detalhe.traduzido ?? l.evento)} · {l.objeto_nome}
                {l.antes || l.depois ? ` (${l.antes ?? "—"} → ${l.depois ?? "—"})` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
