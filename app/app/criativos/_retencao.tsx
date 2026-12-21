"use client";
/**
 * A CURVA DOS VÍDEOS no estúdio: em que segundo cada vídeo perde as pessoas, contra a média da conta. Lê a Meta na
 * hora (`GET /api/v1/criativos/retencao`); a regra mora em `lib/criativos/retencao.ts`.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { CurvaDoAnuncio, QuedaDoAnuncio } from "@/lib/criativos/retencao";

import { NotaAntesDePostar } from "./_nota-antes-de-postar";
import { RaioXDoVideo } from "./_raio-x";

interface Resposta {
  de: string;
  ate: string;
  media: number[] | null;
  anuncios: Array<CurvaDoAnuncio & { queda: QuedaDoAnuncio | null }>;
}

const L = 320;
const A = 120;
const x = (s: number, n: number) => (s / (n - 1)) * L;
const y = (v: number) => A - (v / 100) * A;
const caminho = (pontos: readonly number[]) => pontos.map((v, s) => `${s ? "L" : "M"}${x(s, pontos.length).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");

function Grafico({ curva, media, queda, nome }: { curva: number[]; media: number[] | null; queda: QuedaDoAnuncio | null; nome: string }) {
  const t = useT();
  const n = curva.length;
  return (
    <svg viewBox={`-28 -8 ${L + 40} ${A + 30}`} className="w-full max-w-xl" role="img" aria-label={`${t("Retenção de")} ${nome}`}>
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={0} x2={L} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
          <text x={-6} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">{v}%</text>
        </g>
      ))}
      {[0, 3, 5, 10, 15].map((s) => (
        <text key={s} x={x(s, n)} y={A + 16} textAnchor="middle" className="fill-muted-foreground text-[10px]">{s}s</text>
      ))}
      {media ? <path d={caminho(media)} fill="none" className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="4 4" /> : null}
      <path d={caminho(curva)} fill="none" className="stroke-primary" strokeWidth={2.5} strokeLinejoin="round" />
      {queda ? <circle cx={x(queda.segundo, n)} cy={y(curva[queda.segundo] ?? 0)} r={5} className="fill-destructive" /> : null}
    </svg>
  );
}

export function CurvaDosVideos() {
  const t = useT();
  const [dias, setDias] = useState("7");
  const [aberto, setAberto] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["criativos-retencao", dias],
    queryFn: () => apiClient.get<{ data: Resposta }>(`/api/v1/criativos/retencao?dias=${dias}`),
    retry: false,
  });
  const r = q.data?.data;
  const lista = r?.anuncios ?? [];
  const selecionado = lista.find((a) => a.adId === aberto) ?? lista.find((a) => !a.poucoDado) ?? null;

  return (
    <Card className="flex flex-col gap-4 p-5" data-testid="criativos-curva">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("Em que segundo cada vídeo perde as pessoas")}</h2>
          <p className="text-muted-foreground text-xs">{t("De quem deu play, quantos ainda assistem em cada segundo. A linha tracejada é a média da conta.")}</p>
        </div>
        <Select value={dias} onValueChange={setDias}>
          <SelectTrigger className="w-36" aria-label={t("Período")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="7">{t("Últimos 7 dias")}</SelectItem>
            <SelectItem value="14">{t("Últimos 14 dias")}</SelectItem>
            <SelectItem value="30">{t("Últimos 30 dias")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {q.isLoading ? <p className="text-muted-foreground text-sm">{t("Lendo as curvas na Meta…")}</p> : null}
      {q.isError ? <p className="text-destructive text-sm">{t("Não deu para ler a Meta agora. Confira a conexão com a Meta e a conta padrão.")}</p> : null}
      {r && lista.length === 0 ? <p className="text-muted-foreground text-sm">{t("Nenhum vídeo rodou neste período.")}</p> : null}

      {selecionado ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">{selecionado.nome}</p>
          <Grafico curva={selecionado.curva} media={r?.media ?? null} queda={selecionado.queda} nome={selecionado.nome} />
          <RaioXDoVideo
            key={selecionado.adId}
            adId={selecionado.adId}
            nome={selecionado.nome}
            curva={selecionado.curva}
            segundoDaQueda={selecionado.queda?.segundo ?? null}
          />
        </div>
      ) : null}

      {lista.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr>
                <th className="py-1 pr-3">{t("Vídeo")}</th>
                <th className="py-1 pr-3 text-right">{t("Plays")}</th>
                <th className="py-1 pr-3 text-right">{t("No 3º segundo")}</th>
                <th className="py-1">{t("Onde perde")}</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.adId} className={`border-t ${a.adId === selecionado?.adId ? "bg-muted/50" : ""}`}>
                  <td className="py-1.5 pr-3">
                    <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => setAberto(a.adId)}>{a.nome}</button>
                  </td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{a.plays.toLocaleString("pt-BR")}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{a.curva[3]}%{r?.media ? <span className="text-muted-foreground text-xs"> / {r.media[3]}%</span> : null}</td>
                  <td className="py-1.5">
                    {a.poucoDado
                      ? <span className="text-muted-foreground">{t("Pouco play ainda")}</span>
                      : a.queda
                        ? t("No {s}º segundo, {p} pontos abaixo da média").replace("{s}", String(a.queda.segundo)).replace("{p}", String(a.queda.pontosAbaixo))
                        : <span className="text-muted-foreground">{t("Segura igual ou melhor que a média")}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <NotaAntesDePostar media={r?.media ?? []} />
    </Card>
  );
}
