"use client";
/**
 * O VÍDEO GRAVADO: a pessoa grava no celular, do jeito que sair, e o editor do produtor devolve o vídeo de anúncio —
 * sem pausa, sem "ãh", sem a tomada errada, com corte e zoom, legenda palavra a palavra e efeitos. O arquivo vai do
 * navegador direto ao produtor, com o bilhete que `/api/v1/criativos/gravado` pede (o proxy deste app não seguraria
 * 300 MB). O vídeo fica guardado como criativo com código CR-XXXXX, como os ângulos.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { EstadoDaEdicao } from "@/lib/criativos/video";

type Proporcao = "9:16" | "4:5" | "1:1";
type Estado = Omit<EstadoDaEdicao, "etapa"> & { etapa: string; codigo: string };
const BYTES_MAXIMOS = 300 * 1024 * 1024;


/** PUT direto ao produtor, com progresso. */
function enviar(endereco: string, arquivo: File, progresso: (fracao: number) => void): Promise<void> {
  return new Promise((ok, falha) => {
    const x = new XMLHttpRequest();
    x.open("PUT", endereco);
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = (ev) => ev.lengthComputable && progresso(ev.loaded / ev.total);
    x.onload = () => {
      if (x.status < 300) return ok();
      let erro = `falhou (${x.status})`;
      try {
        erro = (JSON.parse(x.responseText) as { erro?: string }).erro ?? erro;
      } catch {}
      falha(new Error(erro));
    };
    x.onerror = () => falha(new Error("A conexão caiu no envio."));
    x.send(arquivo);
  });
}

export function VideoGravado() {
  const t = useT();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [cta, setCta] = useState("");
  const [proporcao, setProporcao] = useState<Proporcao>("9:16");
  const [enviando, setEnviando] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [id, setId] = useState<string | null>(null);

  const estado = useQuery({
    queryKey: ["criativo-gravado", id],
    queryFn: () => apiClient.get<{ data: Estado }>(`/api/v1/criativos/gravado?id=${id}`),
    enabled: id !== null && enviando === null,
    refetchInterval: (q) => (q.state.data?.data?.pronto || q.state.data?.data?.falhou ? false : 5_000),
  });

  async function editar() {
    setErro("");
    if (!arquivo) return setErro(t("Escolha o vídeo gravado."));
    if (arquivo.size > BYTES_MAXIMOS) return setErro(t("Vídeo maior que 300 MB."));
    setEnviando(0);
    try {
      const r = await apiClient.post<{ data: { id: string; envio: string } }>("/api/v1/criativos/gravado", {
        nome: arquivo.name.replace(/\.[^.]+$/, "").slice(0, 120),
        cta,
        proporcao,
      });
      setId(r.data.id);
      await enviar(r.data.envio, arquivo, setEnviando);
    } catch (err) {
      setId(null);
      if (err instanceof Error && !("status" in err)) setErro(err.message);
      else showApiError(err);
    } finally {
      setEnviando(null);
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
          <Input id="gravado-arquivo" type="file" accept="video/*" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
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
      <div className="flex items-center gap-3">
        <Button type="button" disabled={enviando !== null} onClick={() => void editar()}>
          {enviando !== null ? `${t("Enviando…")} ${Math.round(enviando * 100)}%` : t("Editar este vídeo")}
        </Button>
        {erro ? (
          <p className="text-destructive text-sm" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
      {v && enviando === null ? (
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
