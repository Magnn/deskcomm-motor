"use client";
/**
 * O ESTÚDIO DE CRIATIVOS: a pessoa diz o que vende; o sistema lê as conversas e os anúncios que trouxeram receita e
 * devolve ângulos prontos (copy da Meta, ganchos, roteiro de vídeo, carrossel), cada um conferido pelo fiscal da Meta.
 * Nada é gravado nem publicado daqui: é rascunho para copiar.
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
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
import type { ResultadoDoEstudio } from "@/lib/criativos/gerar";
import { Copy } from "@/lib/ui/icons";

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

export function EstudioDeCriativos() {
  const t = useT();
  const [produto, setProduto] = useState("");
  const [preco, setPreco] = useState("");
  const [publico, setPublico] = useState("");
  const [objetivo, setObjetivo] = useState<Objetivo>("venda");
  const [quantidade, setQuantidade] = useState("4");

  const gerar = useMutation({
    mutationFn: () =>
      apiClient.post<{ data: ResultadoDoEstudio }>(
        "/api/v1/criativos",
        { produto, preco: preco || undefined, publico: publico || undefined, objetivo, quantidade: Number(quantidade) },
        { timeoutMs: 300_000 },
      ),
    onError: showApiError,
  });
  const r = gerar.data?.data;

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
        <Button type="button" disabled={produto.trim().length < 3 || gerar.isPending} onClick={() => gerar.mutate()}>
          {gerar.isPending ? t("Lendo as conversas e escrevendo…") : t("Gerar anúncios")}
        </Button>
      </Card>

      {r ? (
        <>
          <Card className="flex flex-col gap-3 p-5">
            <h2 className="text-lg font-semibold">{t("O que seus clientes dizem")}</h2>
            <p className="text-muted-foreground text-xs">
              {t("Lido de {compraram} falas de quem comprou e {nao} de quem não comprou.")
                .replace("{compraram}", String(r.fontes.falasDeQuemComprou))
                .replace("{nao}", String(r.fontes.falasDeQuemNaoComprou))}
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
              <p className="text-muted-foreground text-xs">
                {t("Partiu de {n} anúncios que já trouxeram venda.").replace("{n}", String(r.fontes.vencedores.length))}
              </p>
            ) : null}
          </Card>

          {r.angulos.map((a) => {
            const bloqueios = a.fiscal.filter((x) => x.gravidade === "bloqueia");
            const meta = `${a.texto_principal}\n\n${a.titulo}\n${a.descricao}`;
            return (
              <Card key={a.nome} className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">{a.nome}</h2>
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
              </Card>
            );
          })}
        </>
      ) : null}
    </div>
  );
}
