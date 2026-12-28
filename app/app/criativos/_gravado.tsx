"use client";
/**
 * O VÍDEO GRAVADO: a pessoa grava no celular, do jeito que sair, e o editor do produtor devolve o vídeo de anúncio —
 * sem pausa, sem "ãh", sem a tomada errada, com corte e zoom, legenda palavra a palavra e efeitos. O arquivo vai do
 * navegador direto ao produtor, com o bilhete que `/api/v1/criativos/gravado` pede (o proxy deste app não seguraria
 * 300 MB). O vídeo fica guardado como criativo com código CR-XXXXX, como os ângulos.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { EnvioParado, enviarEmPedacos, segundosQueFaltam, transporteDoNavegador } from "@/lib/criativos/envio-em-pedacos";
import type { EstadoDaEdicao } from "@/lib/criativos/video";

type Proporcao = "9:16" | "4:5" | "1:1";
type Estado = Omit<EstadoDaEdicao, "etapa"> & { etapa: string; codigo: string };
const BYTES_MAXIMOS = 300 * 1024 * 1024;
const SEGUNDOS_MAXIMOS = 600;

interface Envio {
  id: string;
  endereco: string;
  enviados: number;
  /** Hora da última notícia de progresso (o render não lê o relógio). */
  medidoEm: number;
  total: number;
  /** Onde este trecho começou (bytes e hora), para o tempo que falta medir só o trecho atual. */
  trecho: { bytes: number; ms: number };
  parado: { mensagem: string; retomavel: boolean } | null;
}

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0);
const relogio = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function VideoGravado() {
  const t = useT();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<{ url: string; duracao: number | null } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [cta, setCta] = useState("");
  const [proporcao, setProporcao] = useState<Proporcao>("9:16");
  const [envio, setEnvio] = useState<Envio | null>(null);
  const [erro, setErro] = useState("");
  const [id, setId] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const enviando = envio !== null && envio.parado === null;

  // Solta o arquivo da memória ao sair da tela.
  const urlDaPrevia = useRef<string | null>(null);
  useEffect(() => () => void (urlDaPrevia.current && URL.revokeObjectURL(urlDaPrevia.current)), []);

  // Fechar a aba no meio do envio perde o que falta: o navegador pergunta antes.
  useEffect(() => {
    if (!enviando) return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [enviando]);

  function escolher(f: File | null | undefined) {
    setErro("");
    if (!f) return;
    if (!f.type.startsWith("video/")) return setErro(t("Escolha um arquivo de vídeo."));
    if (f.size > BYTES_MAXIMOS) return setErro(t("Vídeo maior que 300 MB."));
    setEnvio(null);
    setId(null);
    setArquivo(f);
    // A prévia é o próprio arquivo, lido no navegador: prova de que é o vídeo certo antes de mandar 300 MB.
    if (urlDaPrevia.current) URL.revokeObjectURL(urlDaPrevia.current);
    urlDaPrevia.current = URL.createObjectURL(f);
    setPrevia({ url: urlDaPrevia.current, duracao: null });
  }

  const estado = useQuery({
    queryKey: ["criativo-gravado", id],
    queryFn: () => apiClient.get<{ data: Estado }>(`/api/v1/criativos/gravado?id=${id}`),
    enabled: id !== null && !envio,
    refetchInterval: (q) => (q.state.data?.data?.pronto || q.state.data?.data?.falhou ? false : 5_000),
  });

  async function rodar(e: Envio, f: File, desde: number) {
    const agora = Date.now();
    setEnvio({ ...e, enviados: desde, medidoEm: agora, trecho: { bytes: desde, ms: agora }, parado: null });
    try {
      await enviarEmPedacos(e.endereco, f, transporteDoNavegador, (n) => setEnvio((x) => (x ? { ...x, enviados: n, medidoEm: Date.now() } : x)), { desde });
      setEnvio(null);
      setId(e.id);
    } catch (err) {
      const parado = err instanceof EnvioParado ? err : new EnvioParado(t("A conexão caiu."), desde, true);
      setEnvio((x) => (x ? { ...x, enviados: parado.recebidos, parado: { mensagem: parado.message, retomavel: parado.retomavel } } : x));
    }
  }

  async function editar() {
    setErro("");
    if (!arquivo) return setErro(t("Escolha o vídeo gravado."));
    if (previa?.duracao && previa.duracao > SEGUNDOS_MAXIMOS) return setErro(t("Vídeo maior que 10 minutos."));
    try {
      const r = await apiClient.post<{ data: { id: string; envio: string } }>("/api/v1/criativos/gravado", {
        nome: arquivo.name.replace(/\.[^.]+$/, "").slice(0, 120),
        cta,
        proporcao,
      });
      await rodar({ id: r.data.id, endereco: r.data.envio, enviados: 0, medidoEm: 0, total: arquivo.size, trecho: { bytes: 0, ms: Date.now() }, parado: null }, arquivo, 0);
    } catch (err) {
      showApiError(err);
    }
  }

  const v = estado.data?.data;
  const etapas: Record<string, string> = {
    aguardando_envio: t("Recebendo o vídeo…"),
    na_fila: t("Na fila…"),
    ouvindo: t("Ouvindo a fala…"),
    cortando: t("Cortando pausas e repetições…"),
    renderizando: t("Montando o vídeo (legenda, zoom e efeitos)…"),
  };
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div>
        <h2 className="text-lg font-semibold">{t("Editar vídeo gravado")}</h2>
        <p className="text-muted-foreground text-sm">
          {t("Grave falando para a câmera, do jeito que sair. O editor tira as pausas, os \"ãh\" e a tomada errada (quando você repete a frase, vale a última), corta com zoom e põe a legenda palavra a palavra e os efeitos sonoros.")}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2 sm:col-span-3">
          <Label htmlFor="gravado-arquivo">{t("Vídeo gravado (até 10 min, 300 MB)")}</Label>
          <input
            ref={entrada}
            id="gravado-arquivo"
            type="file"
            accept="video/*"
            className="sr-only"
            disabled={enviando}
            onChange={(e) => {
              escolher(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={enviando}
            onClick={() => entrada.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!enviando) setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrastando(false);
              if (!enviando) escolher(e.dataTransfer.files[0]);
            }}
            className={`flex min-h-28 items-center gap-4 rounded-md border-2 border-dashed p-4 text-left transition-colors duration-200 disabled:cursor-not-allowed ${
              arrastando ? "border-primary bg-primary/10 ring-primary/30 ring-4" : "border-border hover:border-primary/60"
            }`}
          >
            {previa ? (
              <video
                src={`${previa.url}#t=0.5`}
                muted
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  setPrevia((p) => (p ? { ...p, duracao: Number.isFinite(d) ? d : null } : p));
                }}
                className="h-24 w-16 shrink-0 rounded-md bg-black object-cover"
              />
            ) : null}
            <span className="flex flex-col gap-1 text-sm">
              {arrastando ? (
                <span className="text-primary font-medium">{t("Solte para usar este vídeo")}</span>
              ) : arquivo ? (
                <>
                  <span className="font-medium break-all">{arquivo.name}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {mb(arquivo.size)} MB{previa?.duracao ? ` · ${relogio(previa.duracao)}` : ""}
                  </span>
                  {!enviando ? <span className="text-primary text-xs">{t("Trocar o vídeo")}</span> : null}
                </>
              ) : (
                <>
                  <span className="font-medium">{t("Arraste o vídeo para cá ou toque para escolher")}</span>
                  <span className="text-muted-foreground">{t("Do celular ou do computador. MP4 ou MOV.")}</span>
                </>
              )}
            </span>
          </button>
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="gravado-cta">{t("Botão no fim (opcional)")}</Label>
          <Input id="gravado-cta" maxLength={40} value={cta} onChange={(e) => setCta(e.target.value)} placeholder={t("Ex.: Fale comigo no WhatsApp")} />
        </div>
        <div className="flex flex-col gap-2">
          <Label>{t("Formato do vídeo")}</Label>
          <Select value={proporcao} onValueChange={(x) => setProporcao(x as Proporcao)}>
            <SelectTrigger aria-label={t("Formato do vídeo")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="9:16">{t("9:16 — Reels e Stories")}</SelectItem>
              <SelectItem value="4:5">{t("4:5 — Feed")}</SelectItem>
              <SelectItem value="1:1">{t("1:1 — Quadrado")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {envio ? (
        <div className="flex flex-col gap-2 rounded-md border p-3" aria-live="polite">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className={envio.parado ? "text-destructive font-medium" : "font-medium"}>
              {envio.parado
                ? envio.parado.retomavel
                  ? t("Envio pausado em {p}% — o vídeo continua guardado aqui.").replace("{p}", String(Math.floor((envio.enviados / envio.total) * 100)))
                  : envio.parado.mensagem
                : t("Enviando o vídeo…")}
            </span>
            <span className="text-muted-foreground tabular-nums">{Math.floor((envio.enviados / envio.total) * 100)}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={t("Envio do vídeo")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.floor((envio.enviados / envio.total) * 100)}
            className="bg-muted h-2 overflow-hidden rounded-full"
          >
            <div
              className={`h-full transition-[width] duration-300 ${envio.parado ? "bg-destructive" : "bg-primary"}`}
              style={{ width: `${(envio.enviados / envio.total) * 100}%` }}
            />
          </div>
          <p className="text-muted-foreground text-xs tabular-nums">
            {mb(envio.enviados)} {t("de")} {mb(envio.total)} MB
            {(() => {
              if (envio.parado) return null;
              const s = segundosQueFaltam(envio.enviados, envio.total, envio.trecho.bytes, envio.medidoEm - envio.trecho.ms);
              return s === null ? null : ` · ${t("faltam cerca de {tempo}").replace("{tempo}", s < 60 ? `${s} s` : `${Math.ceil(s / 60)} min`)}`;
            })()}
          </p>
          {envio.parado ? (
            <div className="flex gap-2">
              {envio.parado.retomavel && arquivo ? (
                <Button type="button" onClick={() => void rodar(envio, arquivo, envio.enviados)}>
                  {t("Continuar de onde parou")}
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={() => setEnvio(null)}>
                {t("Cancelar")}
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <Button type="button" disabled={!arquivo} onClick={() => void editar()}>
            {t("Editar este vídeo")}
          </Button>
        </div>
      )}
      {erro ? (
        <p className="text-destructive text-sm" role="alert">
          {erro}
        </p>
      ) : null}
      {v && !envio ? (
        v.pronto && v.video ? (
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <p className="font-medium">
              {v.codigo} ·{" "}
              {v.plano
                ? t("{original} s gravados → {duracao} s; {cortado} s de pausas e repetições tirados.")
                    .replace("{original}", String(v.plano.original))
                    .replace("{duracao}", v.plano.duracao.toFixed(1))
                    .replace("{cortado}", String(v.plano.cortado))
                : null}
            </p>
            <video src={v.video} poster={v.capa ?? undefined} controls playsInline className="max-h-[480px] w-fit rounded-md" />
            <a href={v.video} download className="text-primary text-sm underline">
              {t("Baixar o vídeo")}
            </a>
          </div>
        ) : (
          <p className="text-muted-foreground rounded-md border p-3 text-sm" role="status">
            {v.falhou ? `${t("O vídeo falhou")}: ${v.erro ?? ""}` : (etapas[v.etapa] ?? t("Editando…"))}
          </p>
        )
      ) : null}
    </Card>
  );
}
