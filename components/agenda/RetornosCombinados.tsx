"use client";
import Link from "next/link";

import { useLocaleDeData } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";

/**
 * OS RETORNOS COMBINADOS — quem combinou com o agente de voltar numa data ("só dia 20", "quando eu receber").
 *
 * O retorno mora em `cron_jobs` (o `followup_turn` agendado pelo agente), não em `calendar_appointments`: um
 * compromisso ali ADIA o atendimento do contato (`lib/agenda/protecao-followup.ts`), dispara lembrete e sincroniza com o
 * Google. Aqui ele só aparece, para quem opera saber quem volta e quando. Somente leitura.
 */
export interface RetornoCombinado {
  id: string;
  quando: string;
  contato: string;
  conversaId: string | null;
  promessa: string;
}

export function RetornosCombinados({ itens, fuso }: { itens: RetornoCombinado[]; fuso: string | null }) {
  const t = useT();
  const locale = useLocaleDeData();
  const formatar = new Intl.DateTimeFormat(locale.code, {
    timeZone: fuso ?? undefined,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <details data-testid="retornos-combinados" className="rounded-md border bg-card text-card-foreground">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">
        {t("Retornos combinados")} ({itens.length})
      </summary>
      <div className="border-t px-4 py-3">
        <p className="mb-3 text-xs text-muted-foreground">
          {t("Quem combinou com o agente de voltar numa data. O agente procura a pessoa no dia marcado.")}
        </p>
        {itens.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Nenhum retorno combinado.")}</p>
        ) : (
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
            {itens.map((r) => (
              <li key={r.id} className="flex flex-col gap-0.5 text-sm sm:flex-row sm:gap-3">
                <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground sm:w-36">
                  {formatar.format(new Date(r.quando))}
                </span>
                <span className="min-w-0">
                  {r.conversaId ? (
                    <Link className="font-medium underline-offset-2 hover:underline" href={`/app/inbox?id=${r.conversaId}`}>
                      {r.contato}
                    </Link>
                  ) : (
                    <span className="font-medium">{r.contato}</span>
                  )}
                  <span className="text-muted-foreground"> — {r.promessa}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
