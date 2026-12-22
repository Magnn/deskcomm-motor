"use client";
/**
 * O ANÚNCIO DO CONCORRENTE: a pessoa envia o vídeo ou o print de um anúncio que viu na Biblioteca de Anúncios da Meta,
 * vê a estrutura dissecada (gancho, promessa, oferta, prova, gatilho, nível, ordem das partes) e o que ele arrisca
 * na Meta, e pede os NOSSOS ângulos com essa estrutura. Envia em `POST /api/v1/criativos/concorrente`; a regra mora
 * em `lib/criativos/concorrente.ts`. Nada é guardado: a dissecação vive só nesta tela.
 */
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useT } from "@/hooks/i18n/useT";
import type { Dissecacao, ResultadoDoConcorrente } from "@/lib/criativos/concorrente";

const TETO: Record<string, number> = {
  "video/mp4": 50,
  "video/quicktime": 50,
  "image/png": 10,
  "image/jpeg": 10,
  "image/webp": 10,
};

export function AnuncioDoConcorrente({ podeGerar, gerando, gerar }: { podeGerar: boolean; gerando: boolean; gerar: (d: Dissecacao) => void }) {
  const t = useT();
  const entrada = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState<{ url: string; video: boolean } | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [r, setR] = useState<ResultadoDoConcorrente | null>(null);

  useEffect(() => () => (previa ? URL.revokeObjectURL(previa.url) : undefined), [previa]);

  async function enviar(arquivo: File) {
    setErro(null);
    const teto = TETO[arquivo.type];
    if (!teto) return setErro(t("Envie um vídeo MP4 ou MOV, ou uma imagem PNG, JPG ou WEBP."));
    if (arquivo.size > teto * 1024 * 1024) return setErro(t("O arquivo passa de {n} MB.").replace("{n}", String(teto)));
    setR(null);
    setPrevia({ url: URL.createObjectURL(arquivo), video: arquivo.type.startsWith("video/") });
    const form = new FormData();
    form.append("arquivo", arquivo);
    setLendo(true);
    try {
      const res = await fetch("/api/v1/criativos/concorrente", { method: "POST", body: form, credentials: "same-origin" });
      const corpo = (await res.json().catch(() => null)) as { data?: ResultadoDoConcorrente; error?: { message?: string } } | null;
      if (!res.ok || !corpo?.data) return setErro(corpo?.error?.message ?? t("Não deu para ler o anúncio agora. Tente de novo."));
      setR(corpo.data);
    } catch {
      setErro(t("Sem conexão. Confira a internet e tente de novo."));
    } finally {
      setLendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  const d = r?.dissecacao;
  const linhas: [string, string][] = d
    ? [
        [t("Formato"), d.formato],
        [t("Gancho"), d.gancho],
        [t("Promessa"), d.promessa],
        [t("Oferta"), d.oferta],
        [t("Prova"), d.prova],
        [t("Gatilho"), d.gatilho],
        [t("Chamada"), d.chamada],
      ]
    : [];

  return (
    <Card className="flex flex-col gap-4 p-5" data-testid="criativos-concorrente">
      <div>
        <h2 className="text-lg font-semibold">{t("Anúncio de um concorrente")}</h2>
        <p className="text-muted-foreground text-sm">
          {t("Baixe o vídeo ou tire um print de um anúncio na Biblioteca de Anúncios da Meta e envie aqui. Você vê a estrutura dele e gera os seus anúncios com a mesma forma, a sua oferta e as palavras dos seus clientes, sem copiar uma frase dele.")}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={entrada}
          type="file"
          accept="video/mp4,video/quicktime,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void enviar(f);
          }}
        />
        <Button type="button" variant="outline" disabled={lendo} onClick={() => entrada.current?.click()}>
          {lendo ? t("Lendo o anúncio… (até 2 minutos)") : r ? t("Enviar outro anúncio") : t("Enviar vídeo ou print")}
        </Button>
        <span className="text-muted-foreground text-xs">{t("O arquivo não fica guardado.")}</span>
      </div>
      {erro ? (
        <p role="alert" className="text-destructive text-sm">
          {erro}
        </p>
      ) : null}

      {previa || d ? (
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          {previa ? (
            previa.video ? (
              <video src={previa.url} muted controls playsInline className="max-h-72 w-40 rounded-md bg-black object-contain" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- prévia local do arquivo escolhido
              <img src={previa.url} alt={t("Anúncio enviado")} className="max-h-72 w-40 rounded-md border object-contain" />
            )
          ) : (
            <span />
          )}
          {d ? (
            <div className="flex flex-col gap-3 text-sm">
              <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
                {linhas
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
              </dl>
              {d.estrutura.length > 0 ? (
                <div>
                  <p className="font-medium">{t("A ordem das partes")}</p>
                  <ol className="text-muted-foreground list-decimal pl-5">
                    {d.estrutura.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {d.por_que_funciona ? (
                <p>
                  <span className="font-medium">{t("Por que funciona")}: </span>
                  {d.por_que_funciona}
                </p>
              ) : null}
              {r && r.riscos.length > 0 ? (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                  <p className="font-medium">{t("O que este anúncio arrisca na Meta (não copie)")}</p>
                  <ul className="list-disc pl-5">
                    {r.riscos.map((x) => (
                      <li key={x.regra}>
                        &ldquo;{x.trecho}&rdquo;: {x.porque}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" disabled={!podeGerar || gerando} onClick={() => gerar(d)}>
                  {gerando ? t("Lendo as conversas e escrevendo…") : t("Gerar meus anúncios com esta estrutura")}
                </Button>
                {!podeGerar ? <span className="text-muted-foreground text-xs">{t("Preencha \"O que você vende\" acima.")}</span> : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
