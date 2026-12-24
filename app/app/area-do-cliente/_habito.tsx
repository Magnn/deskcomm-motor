"use client";

import { Card } from "@/components/ui/card";
import { useT } from "@/hooks/i18n/useT";
import type { FaixaDeDias, Habito } from "@/lib/area-do-cliente/habito";

/** O hábito da área nos últimos 28 dias: dias com visita, visitas sem nenhuma ação e recompra. Regra em `lib/area-do-cliente/habito.ts`. */
export function CartaoDoHabito({ habito: h }: { habito: Habito }) {
  const t = useT();
  const faixa: Record<FaixaDeDias, string> = {
    "1": t("1 dia"),
    "2-3": t("2 a 3 dias"),
    "4-7": t("4 a 7 dias"),
    "8-14": t("8 a 14 dias"),
    "15+": t("15 dias ou mais"),
  };
  const pct = (n: number, de: number) => (de > 0 ? `${Math.round((n / de) * 100)}%` : "—");
  const frase = (texto: string, valores: Record<string, number>) =>
    Object.entries(valores).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), texto);

  return (
    <Card className="p-4" data-testid="area-habito">
      <h2 className="font-semibold">{t("Hábito (últimos 28 dias)")}</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        <section data-testid="area-habito-dias">
          <h3 className="text-sm font-semibold">{t("Dias com visita")}</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {h.diasComVisita.faixas.map((f) => (
              <li key={f.faixa} className="flex justify-between">
                <span>{faixa[f.faixa]}</span>
                <span className="tabular-nums">{f.pessoas}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">{frase(t("{n} pessoas estiveram na área."), { n: h.diasComVisita.pessoas })}</p>
        </section>
        <section data-testid="area-habito-sem-acao">
          <h3 className="text-sm font-semibold">{t("Visitas sem nenhuma ação")}</h3>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{pct(h.visitasSemAcao.semAcao, h.visitasSemAcao.dias)}</p>
          <p className="text-xs text-muted-foreground">
            {frase(t("Em {n} de {total} dias com visita ela só olhou: não tocou em nada nem escreveu."), {
              n: h.visitasSemAcao.semAcao,
              total: h.visitasSemAcao.dias,
            })}
          </p>
        </section>
        <section data-testid="area-habito-recompra">
          <h3 className="text-sm font-semibold">{t("Recompra em 30 dias")}</h3>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{pct(h.recompra.recompraram, h.recompra.base)}</p>
          <p className="text-xs text-muted-foreground">
            {frase(
              t(
                "{n} de {total} pessoas que compraram entre 60 e 30 dias atrás compraram de novo em outro dia, em até 30 dias. Parcela e restante do mesmo trabalho não contam.",
              ),
              { n: h.recompra.recompraram, total: h.recompra.base },
            )}
          </p>
          {h.recompra.incertas > 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {frase(t("Outras {n} pagaram depois algo sem nome do produto (como Pix pela chave), que pode ter sido recompra."), {
                n: h.recompra.incertas,
              })}
            </p>
          ) : null}
        </section>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("Não muda com o período escolhido acima. A recompra mostra o que aconteceu, não o que o app causou: isso só um grupo de controle mostra.")}
      </p>
    </Card>
  );
}
