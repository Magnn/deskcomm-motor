"use client";
/**
 * A VIGIA DE CONCORRENTES: as marcas que a equipe acompanha. O botão abre a Biblioteca de Anúncios da Meta na marca, a
 * pessoa envia o print ou vídeo, e a leitura fica guardada com a data de início. Na semana seguinte ela diz o que
 * continua no ar. A regra mora em `lib/criativos/vigia.ts`; o sistema não busca nada na Meta.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { Dissecacao } from "@/lib/criativos/concorrente";
import { type AnuncioVigiado, DIAS_DE_DESTAQUE, diasNoAr, esperaResposta, horaDeOlhar, linkDaMarca, linkDoAnuncio, type MarcaVigiada } from "@/lib/criativos/vigia";

import { BotaoDeEnvio, EstruturaLida, lerAnuncio } from "./_concorrente";

const ROTA = "/api/v1/criativos/concorrentes";

interface Geracao {
  podeGerar: boolean;
  gerando: boolean;
  gerar: (d: Dissecacao) => void;
}

/** Toda mudança da vigia termina relendo a lista. */
function useMudanca<T>(mudar: (v: T) => Promise<unknown>, aoDarCerto?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: mudar,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["criativos-vigia"] });
      aoDarCerto?.();
    },
    onError: showApiError,
  });
}

function Apagar({ rota, pergunta, explica, rotulo }: { rota: string; pergunta: string; explica: string; rotulo: string }) {
  const t = useT();
  const apagar = useMudanca(() => apiClient.delete(rota));
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" disabled={apagar.isPending} aria-label={`${t("Apagar")}: ${rotulo}`}>
          {t("Apagar")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pergunta}</AlertDialogTitle>
          <AlertDialogDescription>{explica}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancelar")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => apagar.mutate(undefined)}>{t("Apagar")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Anuncio({ a, geracao }: { a: AnuncioVigiado; geracao: Geracao }) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  const rota = `${ROTA}/anuncios/${a.id}`;
  const mudar = useMudanca((corpo: { situacao: "no_ar" | "saiu" } | { no_ar_desde: string | null }) => apiClient.patch(rota, corpo));
  const dias = diasNoAr(a);
  const destaque = !a.saiu_em && dias !== null && dias >= DIAS_DE_DESTAQUE;
  const nome = a.dissecacao.gancho || a.dissecacao.formato || t("Anúncio sem texto");
  return (
    <li className="flex flex-col gap-3 border-t py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <p className="line-clamp-2 text-sm break-words">{nome}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {a.saiu_em ? (
              <Badge variant="neutral">{dias === null ? t("Saiu do ar") : t("Saiu depois de {n} dias").replace("{n}", String(dias))}</Badge>
            ) : dias === null ? (
              <Badge variant="warning">{t("Falta a data de início")}</Badge>
            ) : (
              <Badge variant={destaque ? "success" : "neutral"}>{t("{n} dias no ar").replace("{n}", String(dias))}</Badge>
            )}
            <span className="text-text-muted text-xs">{a.dissecacao.formato}</span>
          </div>
        </div>
        {esperaResposta(a, new Date()) ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Este anúncio continua no ar?")}>
            {a.biblioteca_id ? (
              <Button asChild type="button" variant="ghost" size="sm">
                <a href={linkDoAnuncio(a.biblioteca_id)} target="_blank" rel="noopener noreferrer">
                  {t("Conferir na Biblioteca")}
                </a>
              </Button>
            ) : null}
            <Button type="button" size="sm" disabled={mudar.isPending} onClick={() => mudar.mutate({ situacao: "no_ar" })}>
              {t("Continua no ar")}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={mudar.isPending} onClick={() => mudar.mutate({ situacao: "saiu" })}>
              {t("Saiu")}
            </Button>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`inicio-${a.id}`} className="text-text-muted text-xs">
          {t("Começou em")}
        </Label>
        <Input
          // A data volta do servidor: outra leitura do mesmo anúncio troca o campo.
          key={a.no_ar_desde}
          id={`inicio-${a.id}`}
          type="date"
          className="h-9 w-36"
          defaultValue={a.no_ar_desde ?? ""}
          max={new Date().toISOString().slice(0, 10)}
          onBlur={(e) => {
            const v = e.target.value || null;
            if (v !== a.no_ar_desde) mudar.mutate({ no_ar_desde: v });
          }}
        />
        <Button type="button" variant="ghost" size="sm" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
          {aberto ? t("Fechar a análise") : t("Ver e gerar os meus")}
        </Button>
        {a.saiu_em ? (
          <Button type="button" variant="ghost" size="sm" disabled={mudar.isPending} onClick={() => mudar.mutate({ situacao: "no_ar" })}>
            {t("Voltou ao ar")}
          </Button>
        ) : null}
        <Apagar rota={rota} rotulo={nome} pergunta={t("Apagar esta leitura?")} explica={t("A análise e as datas deste anúncio somem da vigia. Não dá para desfazer.")} />
      </div>
      {aberto ? <EstruturaLida d={a.dissecacao} riscos={a.riscos} {...geracao} /> : null}
    </li>
  );
}

function Marca({ m, geracao }: { m: MarcaVigiada; geracao: Geracao }) {
  const t = useT();
  const qc = useQueryClient();
  const olhei = useMudanca(() => apiClient.post(`${ROTA}/${m.id}`, {}));
  const ler = useMutation({
    mutationFn: async (f: File) => {
      const r = await lerAnuncio(f, t, m.id);
      if ("erro" in r) throw new Error(r.erro);
    },
    onSuccess: () => {
      toast.success(t("Anúncio guardado. Confira a data de início."));
      void qc.invalidateQueries({ queryKey: ["criativos-vigia"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const hora = horaDeOlhar(m, new Date());
  return (
    <section className="rounded-md border px-4 pt-4" aria-label={m.nome}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3">
        <h3 className="min-w-0 font-semibold break-words">{m.nome}</h3>
        {hora ? <Badge variant="warning">{t("Hora de olhar")}</Badge> : <Badge variant="neutral">{t("Olhado esta semana")}</Badge>}
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Button asChild type="button" variant="outline" size="sm">
            <a href={linkDaMarca(m)} target="_blank" rel="noopener noreferrer">
              {t("Abrir na Biblioteca")}
            </a>
          </Button>
          <BotaoDeEnvio size="sm" lendo={ler.isPending} rotulo={t("Enviar vídeo ou print")} enviar={(f) => ler.mutate(f)} />
          {hora && !m.anuncios.some((a) => esperaResposta(a, new Date())) ? (
            <Button type="button" variant="ghost" size="sm" disabled={olhei.isPending} onClick={() => olhei.mutate(undefined)}>
              {t("Olhei, nada novo")}
            </Button>
          ) : null}
          <Apagar
            rota={`${ROTA}/${m.id}`}
            rotulo={m.nome}
            pergunta={t("Parar de acompanhar {nome}?").replace("{nome}", m.nome)}
            explica={t("A marca e as leituras dos anúncios dela somem da vigia. Não dá para desfazer.")}
          />
        </div>
      </div>
      {m.anuncios.length > 0 ? (
        <ul>
          {m.anuncios.map((a) => (
            <Anuncio key={a.id} a={a} geracao={geracao} />
          ))}
        </ul>
      ) : (
        <p className="text-text-muted border-t py-3 text-sm">{t("Abra a marca na Biblioteca, tire um print de um anúncio com a data aparecendo e envie aqui.")}</p>
      )}
    </section>
  );
}

export function VigiaDeConcorrentes(geracao: Geracao) {
  const t = useT();
  const [nome, setNome] = useState("");
  const [link, setLink] = useState("");
  const vigia = useQuery({ queryKey: ["criativos-vigia"], queryFn: () => apiClient.get<{ data: MarcaVigiada[] }>(ROTA) });
  const criar = useMudanca(
    () => apiClient.post(ROTA, { nome, link: link || undefined }),
    () => {
      setNome("");
      setLink("");
    },
  );
  // Quem está na hora de ser olhada vem primeiro.
  const marcas = (vigia.data?.data ?? []).toSorted((a, b) => Number(horaDeOlhar(b, new Date())) - Number(horaDeOlhar(a, new Date())));
  return (
    <Card className="flex flex-col gap-4 p-5" data-testid="criativos-vigia">
      <div>
        <h2 className="text-lg font-semibold">{t("Vigia de concorrentes")}</h2>
        <p className="text-text-muted text-sm">
          {t("Acompanhe as marcas do seu mercado. Toda segunda o sistema lembra você de olhar os anúncios delas e dizer quais continuam no ar. Anúncio que passa de 30 dias é um bom sinal, mas não prova que vende.")}
        </p>
      </div>
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          criar.mutate(undefined);
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="vigia-nome">{t("Nome da marca")}</Label>
          <Input id="vigia-nome" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="vigia-link">{t("Link dela na Biblioteca de Anúncios (opcional)")}</Label>
          <Input id="vigia-link" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.facebook.com/ads/library/?view_all_page_id=…" />
        </div>
        <Button type="submit" disabled={!nome.trim() || criar.isPending}>
          {t("Acompanhar")}
        </Button>
      </form>
      {vigia.isPending ? <p className="text-text-muted text-sm">{t("Carregando…")}</p> : null}
      {vigia.isError ? (
        <p role="alert" className="text-error text-sm">
          {t("Não deu para abrir a vigia agora. Recarregue a página.")}
        </p>
      ) : null}
      {marcas.map((m) => (
        <Marca key={m.id} m={m} geracao={geracao} />
      ))}
    </Card>
  );
}
