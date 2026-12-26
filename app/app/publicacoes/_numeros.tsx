"use client";
/**
 * OS NÚMEROS DOS POSTS: o que cada post do Instagram rendeu e o que a conta ensina (`lib/publicacoes/licao.ts`). Uma
 * parte por conta conectada. O traço (—) é "a Meta não mediu", nunca zero.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { Destaque, Grupo, Licao, PostMedido } from "@/lib/publicacoes/licao";

interface ContaMedida {
  ref: string;
  nome: string;
  posts: (PostMedido & { medido_em: string })[];
  licao: Licao;
}

const CHAVE = ["publicacoes-numeros"];

function useNomes() {
  const t = useT();
  return {
    grupo: {
      reels: t("Reels"),
      feed: t("Foto ou carrossel"),
      manha: t("Post da manhã"),
      tarde: t("Post da tarde"),
      noite: t("Post da noite"),
      madrugada: t("Post da madrugada"),
      legenda_curta: t("Legenda curta"),
      legenda_longa: t("Legenda longa"),
      com_pergunta: t("Legenda com pergunta"),
      sem_pergunta: t("Legenda sem pergunta"),
    } satisfies Record<Grupo, string>,
    motivo: {
      mais_visto: t("Mais visto"),
      mais_guardado: t("Mais salvo e compartilhado (a cada 100 visualizações)"),
      mais_comentado: t("Mais comentado"),
      mais_assistido: t("Mais tempo assistido (segundos)"),
    } satisfies Record<Destaque["motivo"], string>,
  };
}

const resumo = (p: PostMedido | undefined, semLegenda: string) => p?.legenda.split("\n")[0]?.trim() || semLegenda;

export function NumerosDosPosts() {
  const t = useT();
  const qc = useQueryClient();
  const dados = useQuery({ queryKey: CHAVE, queryFn: () => apiClient.get<{ data: { contas: ContaMedida[] } }>("/api/v1/publicacoes/numeros") });
  const medir = useMutation({
    mutationFn: () => apiClient.post<{ data: { posts: number; falhas: number; sem_permissao: boolean } }>("/api/v1/publicacoes/numeros", {}),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: CHAVE });
      if (r.data.falhas > 0) toast.error(t("Uma das contas não deixou ler os números. Reconecte a página em Conexões."));
      else toast.success(t("Números atualizados."));
    },
    onError: showApiError,
  });
  const contas = dados.data?.data.contas ?? [];
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("Números dos posts")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("O que cada post do Instagram rendeu, inclusive os que você postou pelo celular. O sistema mede todo dia de manhã.")}
          </p>
        </div>
        <Button variant="outline" onClick={() => medir.mutate()} disabled={medir.isPending || contas.length === 0} data-testid="numeros-atualizar">
          {medir.isPending ? t("Lendo os números…") : t("Atualizar agora")}
        </Button>
      </header>
      {dados.isLoading ? <Skeleton className="h-64 w-full" /> : null}
      {dados.isError ? <Card className="p-6 text-sm text-error-fg">{t("Não deu para ler os números agora. Recarregue a página.")}</Card> : null}
      {dados.isSuccess && contas.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground" data-testid="numeros-sem-conta">
          {t("Nenhum Instagram conectado. Conecte em Conexões a página do Facebook que tem o seu Instagram ligado a ela.")}
        </Card>
      ) : null}
      {contas.map((c) => (
        <Conta key={c.ref} conta={c} />
      ))}
    </div>
  );
}

function Conta({ conta }: { conta: ContaMedida }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const n = (v: number | null) => (v === null ? "—" : v.toLocaleString(tag));
  return (
    <section className="space-y-3" data-testid="numeros-da-conta">
      <h2 className="text-lg font-semibold">{conta.nome}</h2>
      <CartaoDaLicao conta={conta} />
      {conta.posts.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">{t("Ainda sem posts medidos. Toque em Atualizar agora.")}</Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Post")}</TableHead>
                <TableHead className="text-right">{t("Visualizações")}</TableHead>
                <TableHead className="text-right">{t("Alcance")}</TableHead>
                <TableHead className="text-right">{t("Curtidas")}</TableHead>
                <TableHead className="text-right">{t("Comentários")}</TableHead>
                <TableHead className="text-right">{t("Salvos")}</TableHead>
                <TableHead className="text-right">{t("Compartilhamentos")}</TableHead>
                <TableHead className="text-right">{t("Segundos assistidos")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {conta.posts.map((p) => (
                <TableRow key={p.id} data-testid="numeros-post">
                  <TableCell className="max-w-72">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      {new Date(p.publicado_em).toLocaleDateString(tag, { day: "2-digit", month: "short" })}
                      <Badge variant="neutral">{p.tipo === "reels" ? t("Reels") : t("Post")}</Badge>
                    </div>
                    {p.link ? (
                      <a href={p.link} target="_blank" rel="noopener noreferrer" className="block truncate hover:underline">
                        {resumo(p, t("Sem legenda"))}
                      </a>
                    ) : (
                      <span className="block truncate">{resumo(p, t("Sem legenda"))}</span>
                    )}
                  </TableCell>
                  {[p.numeros.views, p.numeros.alcance, p.numeros.curtidas, p.numeros.comentarios, p.numeros.salvos, p.numeros.compartilhamentos, p.numeros.segundos_assistidos].map((v, i) => (
                    <TableCell key={i} className="text-right tabular-nums">
                      {n(v)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </section>
  );
}

function CartaoDaLicao({ conta }: { conta: ContaMedida }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const nomes = useNomes();
  const { licao } = conta;
  if (licao.situacao === "sem_permissao") {
    return (
      <Card className="p-4 text-sm" data-testid="licao-sem-permissao">
        {t("O Instagram só liberou curtidas e comentários. Para ver visualizações, alcance, salvos e tempo assistido, reconecte a página em Conexões e aceite a permissão de números.")}
      </Card>
    );
  }
  if (licao.situacao === "sem_numeros") {
    return (
      <Card className="p-4 text-sm text-muted-foreground" data-testid="licao-sem-numeros">
        {t("O Instagram ainda não mandou as visualizações destes posts. Pode levar até 2 dias; o sistema tenta de novo todo dia de manhã.")}
      </Card>
    );
  }
  if (licao.situacao === "poucos_posts") {
    return (
      <Card className="p-4 text-sm text-muted-foreground" data-testid="licao-poucos-posts">
        {t("Ainda não dá para concluir nada: a comparação começa com 6 posts de pelo menos 7 dias.")} {t("Faltam")}: {licao.faltam}.
      </Card>
    );
  }
  return (
    <Card className="space-y-3 p-4 text-sm" data-testid="licao-pronta">
      <h3 className="font-semibold">{t("O que seus posts ensinaram")}</h3>
      {licao.indicios.length === 0 ? (
        <p className="text-muted-foreground">{t("Nenhuma diferença grande entre formatos, horários e legendas até agora.")}</p>
      ) : (
        <ul className="space-y-1">
          {licao.indicios.map((i) => (
            <li key={`${i.melhor}-${i.pior}`}>
              <strong>{nomes.grupo[i.melhor]}</strong> {t("teve")} {i.vezes.toLocaleString(tag)}x {t("mais visualizações que")} {nomes.grupo[i.pior].toLowerCase()}{" "}
              <span className="text-muted-foreground">({i.posts} {t("posts")})</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="grid gap-2 sm:grid-cols-2">
        {licao.destaques.map((d) => (
          <div key={d.motivo}>
            <dt className="text-xs text-muted-foreground">
              {nomes.motivo[d.motivo]}: {d.valor.toLocaleString(tag)}
            </dt>
            <dd className="truncate">{resumo(conta.posts.find((p) => p.id === d.post), t("Sem legenda"))}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {t("É indício, não prova. Compara só os posts desta conta com 7 dias ou mais, na mesma idade sempre que possível.")}
      </p>
    </Card>
  );
}
