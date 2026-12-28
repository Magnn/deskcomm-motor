"use client";
/**
 * A NOTA ANTES DE POSTAR: a pessoa envia um vídeo que ainda não foi ao ar e vê, pela régua escrita e pelas lições dos
 * raio-x da própria conta, onde ele deve perder gente e o que mudar antes de postar. Envia em
 * `POST /api/v1/criativos/raio-x/envio` e acompanha em `GET /api/v1/criativos/raio-x?id=`; a regra mora em
 * `lib/criativos/nota-antes-de-postar.ts`. É estimativa, e a tela diz isso.
 */
import { useQuery } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { RaioXGuardado } from "@/lib/criativos/raio-x-guardado";

import { TabelaDosSegundos } from "./_raio-x";

/** O mesmo teto da rota: o proxy corta o corpo em ~51 MB. */
const BYTES_MAXIMOS = 50 * 1024 * 1024;

export function NotaAntesDePostar({ media }: { media: number[] }) {
  const t = useT();
  const entrada = useRef<HTMLInputElement>(null);
  const [id, setId] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["criativos-nota", id],
    enabled: Boolean(id),
    queryFn: () => apiClient.get<{ data: RaioXGuardado | null }>(`/api/v1/criativos/raio-x?id=${id}`),
    refetchInterval: (query) => (query.state.data?.data?.status === "pendente" ? 4000 : false),
    retry: false,
  });

  async function enviar(arquivo: File) {
    setErro(null);
    if (!["video/mp4", "video/quicktime"].includes(arquivo.type)) return setErro(t("Envie um vídeo MP4 ou MOV."));
    if (arquivo.size > BYTES_MAXIMOS) return setErro(t("O vídeo passa de 50 MB. Exporte numa qualidade menor e envie de novo."));
    const form = new FormData();
    form.append("arquivo", arquivo);
    form.append("curva", JSON.stringify(media));
    setEnviando(true);
    try {
      const res = await fetch("/api/v1/criativos/raio-x/envio", { method: "POST", body: form, credentials: "same-origin" });
      const corpo = (await res.json().catch(() => null)) as { data?: RaioXGuardado; error?: { message?: string } } | null;
      if (!res.ok || !corpo?.data) return setErro(corpo?.error?.message ?? t("Não deu para enviar o vídeo agora."));
      setId(corpo.data.id);
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  const rx = q.data?.data ?? null;
  const r = rx?.origem === "envio" ? rx.resultado : null;
  const rodando = enviando || rx?.status === "pendente";

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4" data-testid="criativos-nota-antes-de-postar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{t("Nota antes de postar")}</p>
          <p className="text-muted-foreground text-xs">
            {t("Envie um vídeo que ainda não foi ao ar e veja onde ele deve perder gente. É estimativa pela régua e pelo que já aconteceu na conta, não medida.")}
          </p>
        </div>
        <input
          ref={entrada}
          type="file"
          accept="video/mp4,video/quicktime"
          className="hidden"
          aria-label={t("Escolher vídeo")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void enviar(f);
          }}
        />
        <Button size="sm" disabled={rodando} onClick={() => entrada.current?.click()} data-testid="criativos-nota-enviar">
          {enviando ? t("Enviando…") : rx?.status === "pendente" ? t("Analisando o vídeo…") : r ? t("Enviar outro vídeo") : t("Enviar vídeo")}
        </Button>
      </div>

      {rodando && !enviando ? <p className="text-muted-foreground text-xs">{t("Lendo a fala e olhando cada segundo. Leva até 2 minutos; pode sair da tela.")}</p> : null}
      {erro ? <p className="text-destructive text-sm" role="alert">{erro}</p> : null}
      {rx?.status === "falhou" && !rodando ? <p className="text-destructive text-sm" role="alert">{rx.erro ?? t("O raio-x não terminou. Tente de novo.")}</p> : null}

      {r && !rodando ? (
        <div className="flex flex-col gap-4 text-sm">
          <div className="flex flex-wrap items-baseline gap-3">
            <p className="text-3xl font-semibold tabular-nums" data-testid="criativos-nota-valor">
              {r.nota}
              <span className="text-muted-foreground text-base">/10</span>
            </p>
            <p className="text-muted-foreground text-xs">{t("2 pontos por item da régua cumprido · {nome}").replace("{nome}", rx?.nome ?? "")}</p>
          </div>

          <ul className="flex flex-col gap-1.5">
            {r.criterios.map((c) => (
              <li key={c.chave} className="flex gap-2">
                {c.ok ? <Check className="text-primary mt-0.5 size-4 shrink-0" aria-label={t("Cumpre")} /> : <X className="text-destructive mt-0.5 size-4 shrink-0" aria-label={t("Não cumpre")} />}
                <span>
                  {t(c.texto)}
                  {c.porque ? <span className="text-muted-foreground"> — {c.porque}</span> : null}
                </span>
              </li>
            ))}
          </ul>

          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground text-xs">
                {r.segundo_provavel_da_queda !== null
                  ? t("Onde deve perder mais: {s}º segundo").replace("{s}", String(r.segundo_provavel_da_queda))
                  : t("Onde deve perder mais")}
              </dt>
              <dd>{r.por_que_perde}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">{t("Mudar antes de postar")}</dt>
              <dd className="font-medium">{r.mudar_antes_de_postar}</dd>
            </div>
          </dl>

          <div>
            <p className="text-muted-foreground mb-1 text-xs">{t("O que já fez a conta perder gente")}</p>
            {r.licoes.length ? (
              <ul className="flex flex-col gap-1 text-xs">
                {r.licoes.map((l, i) => (
                  <li key={i}>
                    <span className={l.aparece ? "text-destructive font-medium" : "text-muted-foreground"}>
                      {l.aparece ? t("Aparece neste vídeo") : t("Não aparece")}
                    </span>
                    {" · "}
                    <span className="font-medium">{l.nome}</span>: {l.por_que_perde}
                    {l.aparece && l.onde ? <span className="text-muted-foreground"> ({l.onde})</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-xs">{t("Ainda não há lições: use “Ver por que perde” nos vídeos que já rodaram para a nota aprender com a conta.")}</p>
            )}
          </div>

          <TabelaDosSegundos
            quadros={r.quadros}
            falas={r.falas}
            curva={media}
            segundoMarcado={r.segundo_provavel_da_queda}
            rotuloDaCurva={t("Média da conta")}
          />
        </div>
      ) : null}
    </div>
  );
}
