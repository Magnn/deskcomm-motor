"use client";
/**
 * O RAIO-X DO VÍDEO na curva: o que estava na tela e o que se falava em cada segundo do começo, e por que o vídeo
 * perde gente onde perde. Pede em `POST /api/v1/criativos/raio-x` e acompanha em `GET` até ficar pronto; a regra mora
 * em `lib/criativos/raio-x.ts` e o trabalho em `workers/raio-x-do-video.ts`.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { RaioXGuardado } from "@/lib/criativos/raio-x-guardado";

interface Props {
  adId: string;
  nome: string;
  curva: number[];
  segundoDaQueda: number | null;
}

export function RaioXDoVideo({ adId, nome, curva, segundoDaQueda }: Props) {
  const t = useT();
  const qc = useQueryClient();
  const chave = ["criativos-raio-x", adId];
  const q = useQuery({
    queryKey: chave,
    queryFn: () => apiClient.get<{ data: RaioXGuardado | null }>(`/api/v1/criativos/raio-x?ad_id=${adId}`),
    refetchInterval: (query) => (query.state.data?.data?.status === "pendente" ? 4000 : false),
    retry: false,
  });
  const pedir = useMutation({
    mutationFn: () =>
      apiClient.post<{ data: RaioXGuardado | null }>("/api/v1/criativos/raio-x", {
        ad_id: adId,
        nome,
        curva,
        segundo_da_queda: segundoDaQueda,
      }),
    onSuccess: (r) => qc.setQueryData(chave, r),
  });

  const rx = q.data?.data ?? null;
  const r = rx?.origem === "anuncio" ? rx.resultado : null;
  const rodando = rx?.status === "pendente" || pedir.isPending;

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4" data-testid="criativos-raio-x">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{t("Raio-x do começo do vídeo")}</p>
          <p className="text-muted-foreground text-xs">{t("O que aparece e o que se fala em cada segundo, e por que as pessoas saem.")}</p>
        </div>
        <Button size="sm" variant={r ? "outline" : "default"} disabled={rodando} onClick={() => pedir.mutate()} data-testid="criativos-raio-x-pedir">
          {rodando ? t("Analisando o vídeo…") : r ? t("Analisar de novo") : t("Ver por que perde")}
        </Button>
      </div>

      {rodando ? <p className="text-muted-foreground text-xs">{t("Baixando o vídeo, lendo a fala e olhando cada segundo. Leva até 2 minutos; pode sair da tela.")}</p> : null}
      {pedir.isError ? <p className="text-destructive text-sm">{t("Não deu para pedir o raio-x agora.")}</p> : null}
      {rx?.status === "falhou" && !rodando ? <p className="text-destructive text-sm">{rx.erro ?? t("O raio-x não terminou. Tente de novo.")}</p> : null}

      {r && !rodando ? (
        <div className="flex flex-col gap-3 text-sm">
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground text-xs">{t("O gancho (0–2 s)")}</dt>
              <dd>{r.gancho}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">
                {rx?.segundoDaQueda !== null && rx?.segundoDaQueda !== undefined
                  ? t("No {s}º segundo, onde mais perde").replace("{s}", String(rx.segundoDaQueda))
                  : t("Onde segura")}
              </dt>
              <dd>{r.no_segundo_da_queda}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">{t("Por que as pessoas saem")}</dt>
              <dd>{r.por_que_perde}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">{t("No próximo vídeo")}</dt>
              <dd className="font-medium">{r.proximo_roteiro}</dd>
            </div>
          </dl>

          <TabelaDosSegundos
            quadros={r.quadros}
            falas={r.falas}
            curva={curva}
            segundoMarcado={rx?.segundoDaQueda ?? null}
            rotuloDaCurva={t("Ainda assistem")}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Segundo a segundo: quanto a curva ainda tem, o que está na tela e o que se fala. Usada também pela nota antes de postar. */
export function TabelaDosSegundos({
  quadros,
  falas,
  curva,
  segundoMarcado,
  rotuloDaCurva,
}: {
  quadros: { segundo: number; na_tela: string; texto_na_tela: string }[];
  falas: { de: number; ate: number; texto: string }[];
  curva: number[];
  segundoMarcado: number | null;
  rotuloDaCurva: string;
}) {
  const t = useT();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-muted-foreground text-left">
          <tr>
            <th className="py-1 pr-2">{t("Segundo")}</th>
            <th className="py-1 pr-2">{rotuloDaCurva}</th>
            <th className="py-1 pr-2">{t("Na tela")}</th>
            <th className="py-1">{t("Fala")}</th>
          </tr>
        </thead>
        <tbody>
          {quadros.map((q) => {
            const fala = falas.find((f) => q.segundo >= f.de && q.segundo < f.ate);
            const comeco = fala?.de === q.segundo;
            return (
              <tr key={q.segundo} className={`border-t ${q.segundo === segundoMarcado ? "bg-destructive/10" : ""}`}>
                <td className="py-1 pr-2 tabular-nums">{q.segundo}s</td>
                <td className="py-1 pr-2 tabular-nums">{curva[q.segundo] !== undefined ? `${curva[q.segundo]}%` : "—"}</td>
                <td className="py-1 pr-2">
                  {q.na_tela}
                  {q.texto_na_tela ? <span className="text-muted-foreground"> · “{q.texto_na_tela}”</span> : null}
                </td>
                <td className="text-muted-foreground py-1">{comeco ? fala?.texto : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
