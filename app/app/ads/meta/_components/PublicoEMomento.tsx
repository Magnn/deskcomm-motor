"use client";

import { useT } from "@/hooks/i18n/useT";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import type { PublicoResposta } from "@/hooks/ads/useMetaAds";
import type { Achado, BlocoDoMomento } from "@/lib/anuncio/publico-e-momento";

/**
 * QUEM COMPRA E QUANDO — a idade de quem pagou ao lado de para onde o gasto foi, e a receita por
 * lead por hora, dia da semana e dia do mês. Tudo vem pronto de `/api/v1/ads/meta/publico`; a regra
 * (amostra mínima, achados) mora em `lib/anuncio/publico-e-momento.ts`.
 */

const DIA_DA_SEMANA: Record<string, string> = {
  seg: "Segunda", ter: "Terça", qua: "Quarta", qui: "Quinta", sex: "Sexta", sab: "Sábado", dom: "Domingo",
};

function useFormatos(moeda: string) {
  const tag = useTagDeIdioma();
  return {
    dinheiro: (cents: number) => (cents / 100).toLocaleString(tag, { style: "currency", currency: moeda, maximumFractionDigits: 0 }),
    centavos: (cents: number) =>
      (cents / 100).toLocaleString(tag, { style: "currency", currency: moeda, minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    numero: (n: number, casas = 0) => n.toLocaleString(tag, { maximumFractionDigits: casas }),
  };
}

function Barra({ valor, maximo, classe }: { valor: number; maximo: number; classe: string }) {
  const largura = maximo > 0 ? Math.max(2, Math.round((valor / maximo) * 100)) : 0;
  return (
    <div className="h-2 w-full rounded-full bg-muted" aria-hidden>
      <div className={`h-2 rounded-full ${classe}`} style={{ width: `${largura}%` }} />
    </div>
  );
}

export function PublicoEMomento({ dados, moeda }: { dados: PublicoResposta; moeda: string }) {
  const t = useT();
  const f = useFormatos(moeda);

  const frase = (a: Achado): string => {
    switch (a.tipo) {
      case "idade_fora_do_gasto":
        return t("Quem tem {faixas} anos traz {receita}% da receita, mas leva só {gasto}% do gasto.")
          .replace("{faixas}", a.faixas).replace("{receita}", String(a.parteDaReceitaPct)).replace("{gasto}", String(a.parteDoGastoPct));
      case "idade_desconhecida":
        return t("Só {n}% de quem comprou tem idade conhecida: peça a data de nascimento para esta leitura ficar mais firme.")
          .replace("{n}", String(a.cobertura));
      case "melhor_hora":
        return t("Lead que chega das {faixa} h rende {valor} — {vezes}× a pior faixa do dia.")
          .replace("{faixa}", a.rotulo.replace("-", " às ")).replace("{valor}", f.centavos(a.receitaPorLeadCents)).replace("{vezes}", f.numero(a.vezesAPior, 1));
      case "virada_do_mes":
        return t("Na virada do mês (dia 26 ao 10) cada lead rende {vezes}× o que rende no meio do mês: é quando o dinheiro cai.")
          .replace("{vezes}", f.numero(a.vezes, 1));
      case "melhor_dia_da_semana":
        return t("{dia} é o dia em que cada lead rende mais: {valor}.")
          .replace("{dia}", t(DIA_DA_SEMANA[a.dia] ?? a.dia)).replace("{valor}", f.centavos(a.receitaPorLeadCents));
    }
  };

  const maxIdade = Math.max(...dados.idade.flatMap((l) => [l.parteDoGastoPct, l.parteDaReceitaPct]), 1);

  return (
    <section aria-labelledby="publico-e-momento" className="flex flex-col gap-4 rounded-xl border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="publico-e-momento" className="text-base font-bold">{t("Quem compra e quando")}</h2>
        <span className="text-sm text-muted-foreground">
          {t("Venda de verdade (paga em 48 h, receita em 7 dias) contra o que a plataforma gastou")}
        </span>
      </div>

      {dados.achados.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2">
          {dados.achados.map((a) => (
            <li key={a.tipo} className="rounded-lg border border-accent/30 bg-accent-soft p-3 text-sm font-medium text-pretty">
              {frase(a)}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold">{t("Idade: para onde vai o gasto × de onde vem a receita")}</h3>
          <span className="text-xs text-muted-foreground">
            {t("Idade conhecida de {n} de {total} compradoras")
              .replace("{n}", String(dados.compradorasComIdade)).replace("{total}", String(dados.compradoras))}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-normal">{t("Idade")}</th>
                <th className="w-1/3 px-2 py-2 font-normal">{t("Gasto × receita")}</th>
                <th className="px-2 py-2 text-right font-normal">{t("Gasto")}</th>
                <th className="px-2 py-2 text-right font-normal">{t("Compras na Meta")}</th>
                <th className="px-2 py-2 text-right font-normal">{t("Compradoras")}</th>
                <th className="px-2 py-2 text-right font-normal">{t("Ticket médio")}</th>
              </tr>
            </thead>
            <tbody>
              {dados.idade.map((l) => (
                <tr key={l.faixa} className="border-t">
                  <td className="px-2 py-2 font-medium">{l.faixa}</td>
                  <td className="px-2 py-2">
                    <div className="flex flex-col gap-1" title={`${t("Gasto")} ${l.parteDoGastoPct}% · ${t("Receita")} ${l.parteDaReceitaPct}%`}>
                      <Barra valor={l.parteDoGastoPct} maximo={maxIdade} classe="bg-muted-foreground/50" />
                      <Barra valor={l.parteDaReceitaPct} maximo={maxIdade} classe="bg-accent" />
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{f.dinheiro(l.gastoCents)} <span className="text-muted-foreground">({l.parteDoGastoPct}%)</span></td>
                  <td className="px-2 py-2 text-right tabular-nums">{l.comprasNaPlataforma}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{l.compradoras} <span className="text-muted-foreground">({l.parteDaReceitaPct}%)</span></td>
                  <td className="px-2 py-2 text-right tabular-nums">{l.ticketCents === null ? "—" : f.dinheiro(l.ticketCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-muted-foreground/50" />{t("parte do gasto")}</span>
          <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-accent" />{t("parte da receita")}</span>
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Momento
          titulo={t("Hora em que o lead chega")}
          blocos={dados.porHora}
          rotulo={(r) => `${r.replace("-", "–")} h`}
          extra={(b) => (b.retorno === null || b.retorno === undefined ? null : `${f.numero(b.retorno, 1)}× ${t("retorno estimado")}`)}
          f={f}
        />
        <Momento titulo={t("Dia da semana")} blocos={dados.porDiaDaSemana} rotulo={(r) => t(DIA_DA_SEMANA[r] ?? r)} f={f} />
        <Momento titulo={t("Dia do mês")} blocos={dados.porDiaDoMes} rotulo={(r) => `${t("dia")} ${r.replace("-", "–")}`} f={f} />
      </div>
      <p className="text-xs text-muted-foreground">
        {t("Receita por lead: o que quem chegou naquele momento pagou em até 7 dias, dividido por quantos chegaram. Abaixo de 30 leads o bloco mostra “pouco dado”. Horário no fuso da organização")} ({dados.fuso}).
      </p>
    </section>
  );
}

function Momento({
  titulo,
  blocos,
  rotulo,
  extra,
  f,
}: {
  titulo: string;
  blocos: BlocoDoMomento[];
  rotulo: (r: string) => string;
  extra?: (b: BlocoDoMomento) => string | null;
  f: ReturnType<typeof useFormatos>;
}) {
  const t = useT();
  const maximo = Math.max(...blocos.map((b) => b.receitaPorLeadCents ?? 0), 1);
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-surface-elevated p-3">
      <h3 className="text-sm font-bold">{titulo}</h3>
      <ul className="flex flex-col gap-2">
        {blocos.map((b) => {
          const complemento = extra?.(b);
          return (
            <li key={b.rotulo} className="flex flex-col gap-1 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{rotulo(b.rotulo)}</span>
                <span className="tabular-nums">
                  {b.receitaPorLeadCents === null ? (
                    <span className="text-muted-foreground">{t("pouco dado")}</span>
                  ) : (
                    <>{f.centavos(b.receitaPorLeadCents)} <span className="text-muted-foreground">{t("por lead")}</span></>
                  )}
                </span>
              </div>
              <Barra valor={b.receitaPorLeadCents ?? 0} maximo={maximo} classe="bg-accent" />
              <span className="text-xs text-muted-foreground">
                {b.leads} {t("leads")} · {b.pagaram} {t("pagaram")}
                {b.conversaoPct !== null ? ` (${f.numero(b.conversaoPct, 1)}%)` : ""}
                {complemento ? ` · ${complemento}` : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
