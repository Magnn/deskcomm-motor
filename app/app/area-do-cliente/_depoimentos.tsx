"use client";
/**
 * A aba DEPOIMENTOS do painel da área do cliente: os áudios que a agente coletou na conversa (a cliente gravou e
 * autorizou mostrar, sem o nome dela). Ouvir antes, ajustar o texto e "Mostrar na página" põe o depoimento nas
 * páginas dos quizzes; "Tirar da página" tira. Regra em `lib/area-do-cliente/depoimentos.ts`.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";

type Quiz = "sinastria" | "prosperidade" | "caminhos" | "par" | "sombra";

interface DepoimentoDoPainel {
  storage_path: string;
  assunto: string;
  texto: string;
  quiz: Quiz | null;
  publicado: boolean;
  url: string | null;
}

const CHAVE = ["area", "depoimentos"];
const TODAS = "todas";

function useQuizzes(t: (s: string) => string): { valor: string; rotulo: string }[] {
  return [
    { valor: TODAS, rotulo: t("Todas as páginas") },
    { valor: "sombra", rotulo: t("Quiz Sombra") },
    { valor: "sinastria", rotulo: t("Sinastria") },
    { valor: "par", rotulo: t("Quiz do Par") },
    { valor: "prosperidade", rotulo: t("Quiz da Prosperidade") },
    { valor: "caminhos", rotulo: t("Quiz dos Caminhos") },
  ];
}

function Item({ d }: { d: DepoimentoDoPainel }) {
  const t = useT();
  const qc = useQueryClient();
  const [texto, setTexto] = useState(d.texto);
  const [quiz, setQuiz] = useState<string>(d.quiz ?? TODAS);
  const quizzes = useQuizzes(t);
  const gravar = useMutation({
    mutationFn: (publicar: boolean) =>
      apiClient.post(
        "/api/v1/area/depoimentos",
        publicar
          ? { publicar: true, storage_path: d.storage_path, texto: texto.trim(), quiz: quiz === TODAS ? null : quiz }
          : { publicar: false, storage_path: d.storage_path },
      ),
    onSuccess: (_r, publicar) => {
      void qc.invalidateQueries({ queryKey: CHAVE });
      toast.success(publicar ? t("Depoimento na página.") : t("Depoimento tirado da página."));
    },
    onError: showApiError,
  });
  return (
    <Card className="space-y-3 p-4" data-testid="area-depoimento">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="neutral">{d.assunto}</Badge>
        <Badge variant={d.publicado ? "success" : "neutral"}>{d.publicado ? t("Na página") : t("Fora da página")}</Badge>
      </div>
      {d.url ? <audio controls preload="none" src={d.url} className="w-full" /> : <p className="text-sm text-muted-foreground">{t("O áudio não abriu.")}</p>}
      <div className="space-y-1">
        <Label htmlFor={`texto-${d.storage_path}`}>{t("Texto que aparece com o áudio (sem o nome dela)")}</Label>
        <Textarea id={`texto-${d.storage_path}`} value={texto} maxLength={400} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label>{t("Em qual página")}</Label>
          <Select value={quiz} onValueChange={setQuiz}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {quizzes.map((q) => (
                <SelectItem key={q.valor} value={q.valor}>
                  {q.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button disabled={gravar.isPending || texto.trim().length < 3} onClick={() => gravar.mutate(true)}>
          {d.publicado ? t("Atualizar na página") : t("Mostrar na página")}
        </Button>
        {d.publicado ? (
          <Button variant="outline" disabled={gravar.isPending} onClick={() => gravar.mutate(false)}>
            {t("Tirar da página")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

export function AbaDepoimentos() {
  const t = useT();
  const lista = useQuery({
    queryKey: CHAVE,
    queryFn: () => apiClient.get<{ data: { depoimentos: DepoimentoDoPainel[] } }>("/api/v1/area/depoimentos"),
  });
  if (lista.isLoading) return <Skeleton className="h-40 w-full" />;
  const itens = lista.data?.data.depoimentos ?? [];
  return (
    <div className="space-y-4 pt-4">
      <p className="text-sm text-muted-foreground">
        {t("Os áudios que as clientes gravaram contando como estão depois do trabalho, e autorizaram mostrar sem o nome delas. A agente pede o áudio sozinha, uma vez, a quem comprou há alguns dias. Ouça antes de pôr na página: o áudio pode ter nome ou detalhe que não deve ficar aberto.")}
      </p>
      {itens.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground" data-testid="area-depoimentos-vazio">
          {t("Nenhum depoimento coletado ainda. Eles aparecem aqui quando uma cliente mandar o áudio e autorizar.")}
        </Card>
      ) : (
        itens.map((d) => <Item key={d.storage_path} d={d} />)
      )}
    </div>
  );
}
