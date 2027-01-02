"use client";
/**
 * O ESTÚDIO DE CRIATIVOS: a pessoa diz o que vende; o sistema lê as conversas e os anúncios que trouxeram receita e
 * devolve ângulos prontos (copy da Meta, ganchos, roteiro de vídeo, carrossel), cada um conferido pelo fiscal da Meta.
 * Cada ângulo fica guardado com o código CR-XXXXX; o botão "Subir pausado na Meta" cria o anúncio ao lado de um
 * vencedor (mesma mídia e conjunto, só o texto muda), e a lista embaixo mostra o que cada um trouxe de receita.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { copyToClipboard } from "@/lib/clipboard";
import type { Dissecacao } from "@/lib/criativos/concorrente";
import type { Angulo, ResultadoDoEstudio } from "@/lib/criativos/gerar";
import type { CriativoGuardado } from "@/lib/criativos/guardados";
import type { EstadoDoVideo } from "@/lib/criativos/video";
import type { Vencedor } from "@/lib/criativos/fontes";
import { nomeDoGatilho } from "@/lib/criativos/gatilhos";
import type { ConjuntoDaConta } from "@/lib/plataformas-de-anuncio/meta/anuncio-com-texto-novo";
import { Copy } from "@/lib/ui/icons";

import { AnuncioDoConcorrente } from "./_concorrente";
import { VideoGravado } from "./_gravado";
import { CurvaDosVideos } from "./_retencao";
import { VigiaDeConcorrentes } from "./_vigia";

type Objetivo = "venda" | "conversa" | "recompra";

function Copiar({ texto }: { texto: string }) {
  const t = useT();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => {
        void copyToClipboard(texto).then((copiou) => (copiou ? toast.success(t("Copiado.")) : toast.error(t("Não consegui copiar."))));
      }}
    >
      <Copy className="mr-1 h-4 w-4" />
      {t("Copiar")}
    </Button>
  );
}

const reais = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type AnguloGuardado = Angulo & { id?: string; codigo?: string };

function SubirNaMeta({ angulo, vencedores }: { angulo: AnguloGuardado; vencedores: Vencedor[] }) {
  const t = useT();
  const qc = useQueryClient();
  const [base, setBase] = useState(vencedores[0]?.anuncio ?? "");
  const [conjunto, setConjunto] = useState("base");
  const conjuntos = useQuery({
    queryKey: ["criativos-conjuntos"],
    queryFn: () => apiClient.get<{ data: ConjuntoDaConta[] }>("/api/v1/criativos/conjuntos"),
    staleTime: 300_000,
    retry: false,
  });
  const subir = useMutation({
    mutationFn: () =>
      apiClient.post<{ data: { metaAdId: string } }>(`/api/v1/criativos/${angulo.id}/meta`, {
        anuncio_base: base,
        ...(conjunto !== "base" ? { conjunto } : {}),
      }),
    onSuccess: () => {
      toast.success(t("Anúncio criado pausado na Meta. Ligue no Gerenciador quando quiser testar."));
      void qc.invalidateQueries({ queryKey: ["criativos"] });
    },
    onError: showApiError,
  });
  if (!angulo.id || vencedores.length === 0 || angulo.fiscal.some((x) => x.gravidade === "bloqueia")) return null;
  if (subir.isSuccess) return <Badge variant="secondary">{t("Na Meta, pausado")} · {angulo.codigo}</Badge>;
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-end">
      <div className="flex flex-1 flex-col gap-2">
        <Label>{t("Mesma imagem ou vídeo e mesmo conjunto do anúncio")}</Label>
        <Select value={base} onValueChange={setBase}>
          <SelectTrigger aria-label={t("Anúncio base")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {vencedores.map((v) => (
              <SelectItem key={v.anuncio} value={v.anuncio}>
                {(v.titulo ?? v.anuncio).slice(0, 60)} · {reais(v.receitaCents)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-1 flex-col gap-2">
        <Label>{t("Onde subir")}</Label>
        <Select value={conjunto} onValueChange={setConjunto}>
          <SelectTrigger aria-label={t("Onde subir")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="base">{t("No mesmo conjunto do anúncio base")}</SelectItem>
            {(conjuntos.data?.data ?? []).map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {`${c.campanha} › ${c.nome}`.slice(0, 80)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="button" variant="outline" disabled={!base || subir.isPending} onClick={() => subir.mutate()}>
        {subir.isPending ? t("Subindo…") : t("Subir pausado na Meta")}
      </Button>
    </div>
  );
}

type Proporcao = "9:16" | "1:1" | "4:5";

function VideoDoCriativo({ angulo }: { angulo: AnguloGuardado }) {
  const t = useT();
  const [proporcao, setProporcao] = useState<Proporcao>("9:16");
  const [pedido, setPedido] = useState(false);
  const pedir = useMutation({
    mutationFn: () => apiClient.post(`/api/v1/criativos/${angulo.id}/video`, { proporcao }),
    onSuccess: () => setPedido(true),
    onError: showApiError,
  });
  const estado = useQuery({
    queryKey: ["criativo-video", angulo.id],
    queryFn: () => apiClient.get<{ data: EstadoDoVideo | null }>(`/api/v1/criativos/${angulo.id}/video`),
    enabled: pedido,
    // Renderizar leva minutos: confere a cada 10 s até ficar pronto ou falhar.
    refetchInterval: (q) => (q.state.data?.data?.pronto || q.state.data?.data?.falhou ? false : 10_000),
  });
  if (!angulo.id || angulo.fiscal.some((x) => x.gravidade === "bloqueia")) return null;
  const v = estado.data?.data;
  if (v?.pronto && v.video) {
    return (
      <div className="flex flex-col gap-2 rounded-md border p-3">
        <p className="font-medium">{t("Vídeo")}</p>
        <video src={v.video} poster={v.capa ?? undefined} controls playsInline className="max-h-[480px] w-fit rounded-md" />
        <a href={v.video} download className="text-primary text-sm underline">
          {t("Baixar o vídeo")}
        </a>
      </div>
    );
  }
  if (pedido) {
    return (
      <p className="text-muted-foreground rounded-md border p-3 text-sm" role="status">
        {v?.falhou ? `${t("O vídeo falhou")}: ${v.erro ?? ""}` : `${t("Produzindo o vídeo (narração, imagens e legenda)… pode levar alguns minutos.")} ${v?.etapa ?? ""}`}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-end">
      <div className="flex flex-1 flex-col gap-2">
        <Label>{t("Formato do vídeo")}</Label>
        <Select value={proporcao} onValueChange={(v) => setProporcao(v as Proporcao)}>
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
      <Button type="button" variant="outline" disabled={pedir.isPending} onClick={() => pedir.mutate()}>
        {pedir.isPending ? t("Enviando…") : t("Gerar o vídeo")}
      </Button>
    </div>
  );
}

function CriativosGuardados() {
  const t = useT();
  const lista = useQuery({
    queryKey: ["criativos"],
    queryFn: () => apiClient.get<{ data: CriativoGuardado[] }>("/api/v1/criativos"),
  });
  const itens = lista.data?.data ?? [];
  if (itens.length === 0) return null;
  return (
    <Card className="flex flex-col gap-3 p-5">
      <h2 className="text-lg font-semibold">{t("Criativos e o que trouxeram")}</h2>
      <p className="text-muted-foreground text-xs">{t("A receita conta quem chegou pelo anúncio e pagou depois que ele subiu.")}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-left text-xs">
            <tr>
              <th className="py-1 pr-3">{t("Código")}</th>
              <th className="py-1 pr-3">{t("Ângulo")}</th>
              <th className="py-1 pr-3">{t("Situação")}</th>
              <th className="py-1 pr-3 text-right">{t("Conversas")}</th>
              <th className="py-1 pr-3 text-right">{t("Compraram")}</th>
              <th className="py-1 text-right">{t("Receita")}</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((c) => (
              <tr key={c.id} className="border-t">
                <td className="py-1 pr-3 font-mono text-xs">{c.codigo}</td>
                <td className="py-1 pr-3">{c.nome}</td>
                <td className="py-1 pr-3">{c.metaAdId ? t("Na Meta") : c.bloqueios > 0 ? t("Barrado pelo fiscal") : t("Rascunho")}</td>
                <td className="py-1 pr-3 text-right">{c.contatos}</td>
                <td className="py-1 pr-3 text-right">{c.compradores}</td>
                <td className="py-1 text-right">{reais(c.receitaCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function EstudioDeCriativos({ comVideo }: { comVideo: boolean }) {
  const t = useT();
  const [produto, setProduto] = useState("");
  const [preco, setPreco] = useState("");
  const [publico, setPublico] = useState("");
  const [objetivo, setObjetivo] = useState<Objetivo>("venda");
  const [quantidade, setQuantidade] = useState("4");

  const gerar = useMutation({
    mutationFn: ({ variar, concorrente }: { variar?: string; concorrente?: Dissecacao }) =>
      apiClient.post<{ data: ResultadoDoEstudio }>(
        "/api/v1/criativos",
        { produto, preco: preco || undefined, publico: publico || undefined, objetivo, quantidade: Number(quantidade), ...(variar ? { variar } : {}), ...(concorrente ? { concorrente } : {}) },
        { timeoutMs: 300_000 },
      ),
    onError: showApiError,
  });
  const r = gerar.data?.data as (Omit<ResultadoDoEstudio, "angulos"> & { angulos: AnguloGuardado[] }) | undefined;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("Estúdio de criativos")}</h1>
        <p className="text-muted-foreground text-sm">
          {t("Anúncios escritos com as palavras dos seus clientes e o que já vendeu, conferidos contra as regras da Meta.")}
        </p>
      </div>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="criativo-produto">{t("O que você vende")}</Label>
          <Textarea id="criativo-produto" value={produto} onChange={(e) => setProduto(e.target.value)} rows={3} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="criativo-preco">{t("Preço (opcional)")}</Label>
            <Input id="criativo-preco" value={preco} onChange={(e) => setPreco(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="criativo-publico">{t("Para quem (opcional)")}</Label>
            <Input id="criativo-publico" value={publico} onChange={(e) => setPublico(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>{t("Objetivo")}</Label>
            <Select value={objetivo} onValueChange={(v) => setObjetivo(v as Objetivo)}>
              <SelectTrigger aria-label={t("Objetivo")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="venda">{t("Vender")}</SelectItem>
                <SelectItem value="conversa">{t("Abrir conversa")}</SelectItem>
                <SelectItem value="recompra">{t("Trazer quem já comprou")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label>{t("Quantos ângulos")}</Label>
            <Select value={quantidade} onValueChange={setQuantidade}>
              <SelectTrigger aria-label={t("Quantos ângulos")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["2", "3", "4", "5", "6"].map((n) => (
                  <SelectItem key={n} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button type="button" disabled={produto.trim().length < 3 || gerar.isPending} onClick={() => gerar.mutate({})}>
          {gerar.isPending ? t("Lendo as conversas e escrevendo…") : t("Gerar anúncios")}
        </Button>
      </Card>

      <AnuncioDoConcorrente podeGerar={produto.trim().length >= 3} gerando={gerar.isPending} gerar={(concorrente) => gerar.mutate({ concorrente })} />
      <VigiaDeConcorrentes podeGerar={produto.trim().length >= 3} gerando={gerar.isPending} gerar={(concorrente) => gerar.mutate({ concorrente })} />

      {r ? (
        <>
          <Card className="flex flex-col gap-3 p-5">
            <h2 className="text-lg font-semibold">{t("O que seus clientes dizem")}</h2>
            <p className="text-muted-foreground text-xs">
              {t("Lido de {compraram} falas de quem comprou e {nao} de quem não comprou.")
                .replace("{compraram}", String(r.fontes.falasDeQuemComprou))
                .replace("{nao}", String(r.fontes.falasDeQuemNaoComprou))}
              {r.fontes.raiosX ? ` ${t("Levou em conta o raio-x de {n} vídeos que já rodaram.").replace("{n}", String(r.fontes.raiosX))}` : null}
            </p>
            {r.voz.frases_literais.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm">
                {r.voz.frases_literais.map((f) => (
                  <li key={f} className="border-l-2 pl-3 italic">
                    {f}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              {(
                [
                  [t("Dores"), r.voz.dores],
                  [t("Desejos"), r.voz.desejos],
                  [t("O que trava a compra"), r.voz.objecoes],
                  [t("O que faz comprar"), r.voz.gatilhos_de_compra],
                ] as const
              ).map(([titulo, itens]) => (
                <div key={titulo}>
                  <p className="font-medium">{titulo}</p>
                  <ul className="text-muted-foreground list-disc pl-5">
                    {itens.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {r.fontes.vencedores.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground text-xs">
                  {t("Partiu de {n} anúncios que já trouxeram venda.").replace("{n}", String(r.fontes.vencedores.length))}
                </p>
                <p className="text-sm font-medium">{t("Variar o gancho de um campeão")}</p>
                <p className="text-muted-foreground text-xs">{t("Mantém a oferta e o corpo do anúncio que vende e troca só o começo: uma variação por gatilho.")}</p>
                <ul className="flex flex-col gap-2">
                  {r.fontes.vencedores.slice(0, 5).map((v) => (
                    <li key={v.anuncio} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">
                        {(v.titulo ?? v.anuncio).slice(0, 60)} · {reais(v.receitaCents)}
                      </span>
                      <Button type="button" size="sm" variant="outline" disabled={gerar.isPending || produto.trim().length < 3} onClick={() => gerar.mutate({ variar: v.anuncio })}>
                        {t("Variar o gancho")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>

          {r.angulos.map((a) => {
            const bloqueios = a.fiscal.filter((x) => x.gravidade === "bloqueia");
            const meta = `${a.texto_principal}\n\n${a.titulo}\n${a.descricao}`;
            return (
              <Card key={a.nome} className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">{a.nome}</h2>
                  {a.gatilho ? <Badge variant="outline">{t(nomeDoGatilho(a.gatilho))}</Badge> : null}
                  {bloqueios.length > 0 ? (
                    <Badge variant="destructive">{t("Fiscal da Meta: reescreva antes de publicar")}</Badge>
                  ) : (
                    <Badge variant="secondary">{t("Fiscal da Meta: aprovado")}</Badge>
                  )}
                </div>
                <p className="text-sm">{a.ideia_central}</p>
                <p className="text-muted-foreground text-xs">
                  {t("Baseado em")}: {a.baseado_em}
                </p>
                {a.fiscal.length > 0 ? (
                  <ul className="flex flex-col gap-1 text-xs">
                    {a.fiscal.map((x) => (
                      <li key={x.regra}>
                        <span className={x.gravidade === "bloqueia" ? "text-destructive font-medium" : "font-medium"}>“{x.trecho}”</span> — {x.porque}{" "}
                        {x.comoReescrever}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div>
                  <p className="font-medium">{t("Ganchos")}</p>
                  <ul className="list-disc pl-5 text-sm">
                    {[a.gancho, ...a.ganchos_alternativos].map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{t("Texto do anúncio")}</p>
                    <Copiar texto={meta} />
                  </div>
                  <p className="whitespace-pre-line text-sm">{a.texto_principal}</p>
                  <p className="mt-2 text-sm">
                    <span className="font-medium">{t("Título")}:</span> {a.titulo} · <span className="font-medium">{t("Descrição")}:</span> {a.descricao} ·{" "}
                    <span className="font-medium">{t("Botão")}:</span> {a.botao}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{t("Roteiro do vídeo")}</p>
                    <Copiar texto={a.roteiro_video.map((c, i) => `${i + 1}. ${c.fala}\n   [${c.na_tela}] ${c.imagem}`).join("\n")} />
                  </div>
                  <ol className="flex flex-col gap-2 text-sm">
                    {a.roteiro_video.map((c, i) => (
                      <li key={`${i}-${c.fala}`}>
                        <span className="font-medium">{i + 1}.</span> {c.fala}
                        <span className="text-muted-foreground block text-xs">
                          {c.na_tela} · {c.imagem}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{t("Carrossel")}</p>
                    <Copiar texto={a.carrossel.map((c, i) => `${i + 1}. ${c.titulo}\n${c.texto}`).join("\n\n")} />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {a.carrossel.map((c, i) => (
                      <div key={`${i}-${c.titulo}`} className="bg-muted rounded-md p-2 text-xs">
                        <p className="font-medium">{c.titulo}</p>
                        <p>{c.texto}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="text-muted-foreground text-xs">{a.por_que_funciona}</p>
                {comVideo ? <VideoDoCriativo angulo={a} /> : null}
                <SubirNaMeta angulo={a} vencedores={r.fontes.vencedores} />
              </Card>
            );
          })}
        </>
      ) : null}
      {comVideo ? <VideoGravado /> : null}
      <CurvaDosVideos />
      <CriativosGuardados />
    </div>
  );
}
