"use client";
/**
 * A JORNADA NO APP no painel da área do cliente: onde cada cliente está hoje e o funil por semana de entrada.
 * Só mede — as ações de cada estado vêm depois. Regra em `lib/area-do-cliente/jornada.ts`.
 */
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { ContagemDoEstado, Coorte, EstadoNoApp, Taxa } from "@/lib/area-do-cliente/jornada";
import { rotulosDoEstado } from "@/lib/area-do-cliente/jornada-rotulos";

interface Jornada {
  hoje: string;
  pessoas: number;
  estados: ContagemDoEstado[];
  coortes: Coorte[];
}

function Celula({ taxa }: { taxa: Taxa }) {
  if (taxa.base === 0) return <td className="py-2 text-right text-muted-foreground">—</td>;
  return (
    <td className="py-2 text-right tabular-nums">
      {Math.round((100 * taxa.sim) / taxa.base)}%
      <span className="ml-1 text-xs text-muted-foreground">
        {taxa.sim}/{taxa.base}
      </span>
    </td>
  );
}

export function JornadaNoApp() {
  const t = useT();
  const rotulos = rotulosDoEstado(t);
  const [aberto, setAberto] = useState<EstadoNoApp | null>(null);
  const q = useQuery({
    queryKey: ["area", "jornada"],
    queryFn: () => apiClient.get<{ data: Jornada }>("/api/v1/area/jornada"),
  });
  if (q.isLoading) return <Skeleton className="h-64 w-full" />;
  const j = q.data?.data;
  if (q.isError || !j) return <Card className="p-6 text-sm text-error-fg">{t("Erro ao carregar a jornada no app.")}</Card>;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card className="p-4" data-testid="area-estados">
        <h2 className="font-semibold">{t("Onde cada cliente está hoje")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {j.pessoas} {t("clientes que passaram pelo app nos últimos 60 dias. Cada uma conta em um estado só.")}
        </p>
        <ul className="mt-3 divide-y divide-border text-sm">
          {j.estados.map((e) => (
            <li key={e.estado} className="py-2">
              <button
                type="button"
                className="flex w-full items-baseline justify-between gap-3 text-left disabled:cursor-default"
                onClick={() => setAberto(aberto === e.estado ? null : e.estado)}
                disabled={e.pessoas === 0}
                aria-expanded={aberto === e.estado}
              >
                <span>
                  <span className={e.pessoas === 0 ? "text-muted-foreground" : "font-medium"}>{rotulos[e.estado].nome}</span>
                  <span className="block text-xs text-muted-foreground">{rotulos[e.estado].quer_dizer}</span>
                </span>
                <span className="tabular-nums">{e.pessoas}</span>
              </button>
              {aberto === e.estado ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {e.exemplos.map((x) => (
                    <li key={x.contact_id}>
                      <Link
                        href={`/app/contacts/${x.contact_id}`}
                        className="inline-block rounded-md border border-border px-2 py-0.5 text-xs hover:bg-surface-elevated"
                      >
                        {x.nome || t("Sem nome")}
                      </Link>
                    </li>
                  ))}
                  {e.pessoas > e.exemplos.length ? (
                    <li className="px-1 py-0.5 text-xs text-muted-foreground">
                      +{e.pessoas - e.exemplos.length}
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="overflow-x-auto p-4" data-testid="area-coortes">
        <h2 className="font-semibold">{t("Funil por semana de entrada")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("Cada linha são as clientes que entraram no app pela primeira vez naquela semana. Um passo só conta quem já teve o prazo inteiro para fazê-lo.")}
        </p>
        <table className="mt-3 w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1 font-normal">{t("Semana de")}</th>
              <th className="py-1 text-right font-normal">{t("Entraram")}</th>
              <th className="py-1 text-right font-normal">{t("Revelou no 1º dia")}</th>
              <th className="py-1 text-right font-normal">{t("Voltou no dia seguinte")}</th>
              <th className="py-1 text-right font-normal">{t("Voltou em 7 dias")}</th>
              <th className="py-1 text-right font-normal">{t("Aviso ligado")}</th>
              <th className="py-1 text-right font-normal">{t("Comprou depois (14 dias)")}</th>
            </tr>
          </thead>
          <tbody>
            {j.coortes.map((c) => (
              <tr key={c.semana} className="border-t border-border">
                <td className="py-2 tabular-nums">{c.semana.slice(8, 10)}/{c.semana.slice(5, 7)}</td>
                <td className={`py-2 text-right tabular-nums ${c.entraram === 0 ? "text-warning-fg" : ""}`}>{c.entraram}</td>
                <Celula taxa={c.revelou_no_1o_dia} />
                <Celula taxa={c.voltou_no_dia_seguinte} />
                <Celula taxa={c.voltou_em_7_dias} />
                <Celula taxa={c.aviso_ligado} />
                <Celula taxa={c.comprou_depois_em_14_dias} />
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
