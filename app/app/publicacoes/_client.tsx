"use client";
/**
 * O CALENDÁRIO DE POSTS: o mês com o que vai sair (e o que saiu) nas páginas do Facebook e nos Instagrams
 * conectados. Tocar num dia abre um post novo naquele dia; tocar num post mostra o resultado em cada conta e, se
 * ainda não saiu, deixa mudar ou cancelar. Quem publica é o servidor (`api/v1/cron/publicacoes`), nunca esta tela.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { problemaDaPublicacao, type Formato } from "@/lib/publicacoes/regras";
import { CaretLeft, CaretRight, FacebookLogo, InstagramLogo, Plus } from "@/lib/ui/icons";

type Rede = "facebook" | "instagram";

interface Conta {
  id: string;
  rede: Rede;
  nome: string;
  foto: string | null;
}

interface Publicacao {
  id: string;
  texto: string;
  formato: Formato;
  midia_path: string | null;
  midia_tipo: "imagem" | "video" | null;
  contas: string[];
  agendado_para: string;
  status: string;
  resultado: Record<string, { rede: Rede; id?: string; link?: string | null; erro?: string; container?: string }>;
}

interface Midia {
  caminho: string;
  tipo: "imagem" | "video";
  mime: string;
}

const CHAVE = ["publicacoes"];

function inicioDoMes(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** As 6 semanas do mês na grade (começando no domingo). */
function diasDaGrade(mes: Date): Date[] {
  const primeiro = inicioDoMes(mes);
  const inicio = new Date(primeiro);
  inicio.setDate(1 - primeiro.getDay());
  return Array.from({ length: 42 }, (_, i) => new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i));
}

const mesmoDia = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const doisDigitos = (n: number) => String(n).padStart(2, "0");
const dataLocal = (d: Date) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
const horaLocal = (d: Date) => `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;

function corDoStatus(status: string): "success" | "neutral" | "warning" | "error" {
  if (status === "publicado") return "success";
  if (status === "falhou") return "error";
  if (status === "parcial" || status === "processando" || status === "publicando") return "warning";
  return "neutral";
}

function useRotulos() {
  const t = useT();
  return {
    formato: { post: t("Post"), reels: t("Reels"), story: t("Story") } as Record<Formato, string>,
    status: {
      agendado: t("Agendado"),
      publicando: t("Publicando"),
      processando: t("Processando"),
      publicado: t("Publicado"),
      parcial: t("Saiu em parte"),
      falhou: t("Falhou"),
      cancelado: t("Cancelado"),
    } as Record<string, string>,
  };
}

export function CalendarioDePosts() {
  const t = useT();
  const tag = useTagDeIdioma();
  const [mes, setMes] = useState(() => inicioDoMes(new Date()));
  const [aberta, setAberta] = useState<{ dia: Date; publicacao: Publicacao | null } | null>(null);
  const rotulos = useRotulos();
  const grade = useMemo(() => diasDaGrade(mes), [mes]);
  const de = grade[0]!;
  const ate = new Date(grade[41]!.getFullYear(), grade[41]!.getMonth(), grade[41]!.getDate() + 1);
  const dados = useQuery({
    queryKey: [...CHAVE, de.toISOString(), ate.toISOString()],
    queryFn: () =>
      apiClient.get<{ data: { publicacoes: Publicacao[]; contas: Conta[] } }>(
        `/api/v1/publicacoes?de=${encodeURIComponent(de.toISOString())}&ate=${encodeURIComponent(ate.toISOString())}`,
      ),
    refetchInterval: 30_000,
  });
  const contas = dados.data?.data.contas ?? [];
  const publicacoes = dados.data?.data.publicacoes ?? [];
  const hoje = new Date();
  const semana = Array.from({ length: 7 }, (_, i) => new Date(2026, 10, 1 + i).toLocaleDateString(tag, { weekday: "short" }));

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("Calendário de posts")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Agende post, Reels e Story nas suas páginas do Facebook e no Instagram. Na hora marcada, o sistema publica sozinho.")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label={t("Mês anterior")} onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}>
            <CaretLeft />
          </Button>
          <span className="min-w-40 text-center font-medium capitalize">{mes.toLocaleDateString(tag, { month: "long", year: "numeric" })}</span>
          <Button variant="outline" size="icon" aria-label={t("Próximo mês")} onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}>
            <CaretRight />
          </Button>
          <Button onClick={() => setAberta({ dia: new Date(), publicacao: null })} disabled={contas.length === 0} data-testid="publicacao-nova">
            <Plus /> {t("Novo post")}
          </Button>
        </div>
      </header>

      {dados.isLoading ? <Skeleton className="h-[540px] w-full" /> : null}
      {!dados.isLoading && contas.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground" data-testid="publicacoes-sem-conta">
          {t("Nenhuma página conectada. Conecte uma página do Facebook (e o Instagram ligado a ela) em Conexões para agendar posts.")}
        </Card>
      ) : null}

      {!dados.isLoading ? (
        <div className="grid grid-cols-7 overflow-hidden rounded-lg border border-border">
          {semana.map((d) => (
            <div key={d} className="border-b border-border bg-muted/40 px-2 py-1 text-xs font-medium capitalize text-muted-foreground">
              {d}
            </div>
          ))}
          {grade.map((dia) => {
            const doDia = publicacoes.filter((p) => mesmoDia(new Date(p.agendado_para), dia));
            const foraDoMes = dia.getMonth() !== mes.getMonth();
            return (
              <div
                key={dia.toISOString()}
                className={`min-h-24 border-b border-r border-border p-1 ${foraDoMes ? "bg-muted/20 text-muted-foreground" : ""}`}
              >
                <button
                  type="button"
                  className={`mb-1 w-full rounded-md px-1 text-left text-xs hover:bg-muted ${mesmoDia(dia, hoje) ? "font-bold text-primary" : ""}`}
                  onClick={() => contas.length > 0 && setAberta({ dia, publicacao: null })}
                  aria-label={t("Novo post neste dia")}
                >
                  {dia.getDate()}
                </button>
                <div className="space-y-1">
                  {doDia.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setAberta({ dia, publicacao: p })}
                      className={`block w-full truncate rounded-md border px-1 py-0.5 text-left text-[11px] hover:bg-muted ${p.status === "cancelado" ? "line-through opacity-60" : ""}`}
                      data-testid="publicacao-no-dia"
                    >
                      <span className="mr-1 font-medium">{horaLocal(new Date(p.agendado_para))}</span>
                      <Badge variant={corDoStatus(p.status)} className="mr-1 px-1 py-0 text-[10px]">
                        {rotulos.formato[p.formato]}
                      </Badge>
                      {p.texto || rotulos.status[p.status]}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {aberta ? <Editor dia={aberta.dia} publicacao={aberta.publicacao} contas={contas} aoFechar={() => setAberta(null)} /> : null}
    </div>
  );
}

function IconeDaRede({ rede }: { rede: Rede }) {
  return rede === "instagram" ? <InstagramLogo className="size-4" aria-hidden /> : <FacebookLogo className="size-4" aria-hidden />;
}

function Editor({ dia, publicacao, contas, aoFechar }: { dia: Date; publicacao: Publicacao | null; contas: Conta[]; aoFechar: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const rotulos = useRotulos();
  const editavel = !publicacao || publicacao.status === "agendado";
  const quando = publicacao ? new Date(publicacao.agendado_para) : (() => {
    const d = new Date(dia);
    const agora = new Date();
    d.setHours(mesmoDia(d, agora) ? agora.getHours() + 1 : 10, 0, 0, 0);
    return d;
  })();
  const [texto, setTexto] = useState(publicacao?.texto ?? "");
  const [formato, setFormato] = useState<Formato>(publicacao?.formato ?? "post");
  const [escolhidas, setEscolhidas] = useState<string[]>(publicacao?.contas ?? contas.map((c) => c.id));
  const [data, setData] = useState(dataLocal(quando));
  const [hora, setHora] = useState(horaLocal(quando));
  const [midia, setMidia] = useState<Midia | null>(
    publicacao?.midia_path && publicacao.midia_tipo
      ? { caminho: publicacao.midia_path, tipo: publicacao.midia_tipo, mime: publicacao.midia_tipo === "video" ? "video/mp4" : publicacao.midia_path.endsWith(".png") ? "image/png" : "image/jpeg" }
      : null,
  );
  const [enviando, setEnviando] = useState(false);
  const redes = [...new Set(contas.filter((c) => escolhidas.includes(c.id)).map((c) => c.rede))];
  const problema = problemaDaPublicacao({ formato, texto, midia: midia ? { tipo: midia.tipo, mime: midia.mime } : null, redes });

  const enviarArquivo = async (arquivo: File) => {
    setEnviando(true);
    try {
      const form = new FormData();
      form.set("arquivo", arquivo);
      const res = await fetch("/api/v1/publicacoes/midia", { method: "POST", body: form, credentials: "same-origin" });
      const j = (await res.json().catch(() => null)) as { data?: Midia; error?: { message?: string } } | null;
      if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? t("O arquivo não foi enviado."));
      setMidia(j.data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("O arquivo não foi enviado."));
    } finally {
      setEnviando(false);
    }
  };

  const salvar = useMutation({
    mutationFn: () => {
      const corpo = { texto, formato, midia, contas: escolhidas, agendado_para: new Date(`${data}T${hora}`).toISOString() };
      return publicacao ? apiClient.patch(`/api/v1/publicacoes/${publicacao.id}`, corpo) : apiClient.post("/api/v1/publicacoes", corpo);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CHAVE });
      toast.success(t("Post agendado."));
      aoFechar();
    },
    onError: showApiError,
  });
  const cancelar = useMutation({
    mutationFn: () => apiClient.delete(`/api/v1/publicacoes/${publicacao!.id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CHAVE });
      toast.success(t("Post cancelado."));
      aoFechar();
    },
    onError: showApiError,
  });

  return (
    <Dialog open onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{publicacao ? `${rotulos.formato[publicacao.formato]} · ${rotulos.status[publicacao.status] ?? publicacao.status}` : t("Novo post")}</DialogTitle>
        </DialogHeader>

        {publicacao && !editavel ? (
          <div className="space-y-2" data-testid="publicacao-resultado">
            {publicacao.contas.map((id) => {
              const conta = contas.find((c) => c.id === id);
              const r = publicacao.resultado[id];
              return (
                <div key={id} className="flex items-start gap-2 rounded-md border border-border p-2 text-sm">
                  {conta ? <IconeDaRede rede={conta.rede} /> : null}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{conta?.nome ?? t("Conta desconectada")}</p>
                    {r?.erro ? <p className="text-error-fg">{r.erro}</p> : null}
                    {r?.erro && /pages_manage_posts|instagram_content_publish|\(#200\)|\(#10\)/.test(r.erro) ? (
                      <p className="text-xs text-muted-foreground">{t("Falta permissão de publicar: reconecte a página em Conexões.")}</p>
                    ) : null}
                    {r?.link ? (
                      <a href={r.link} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                        {t("Ver o post")}
                      </a>
                    ) : null}
                    {!r?.erro && !r?.id ? <p className="text-muted-foreground">{r?.container ? t("O Instagram está processando o vídeo.") : t("Ainda não saiu.")}</p> : null}
                  </div>
                </div>
              );
            })}
            {publicacao.texto ? <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-2 text-sm">{publicacao.texto}</p> : null}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>{t("Onde publicar")}</Label>
              <div className="space-y-1">
                {contas.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={escolhidas.includes(c.id)}
                      onChange={(e) => setEscolhidas((xs) => (e.target.checked ? [...xs, c.id] : xs.filter((x) => x !== c.id)))}
                    />
                    <IconeDaRede rede={c.rede} />
                    {c.nome}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <Label>{t("Formato")}</Label>
              <Select value={formato} onValueChange={(v) => setFormato(v as Formato)}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="post">{rotulos.formato.post}</SelectItem>
                  <SelectItem value="reels">{rotulos.formato.reels}</SelectItem>
                  <SelectItem value="story">{rotulos.formato.story}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {formato !== "story" ? (
              <div className="space-y-1">
                <Label htmlFor="publicacao-texto">{t("Texto")}</Label>
                <Textarea id="publicacao-texto" rows={5} maxLength={5000} value={texto} onChange={(e) => setTexto(e.target.value)} />
                <p className="text-right text-xs text-muted-foreground">{texto.length}</p>
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="publicacao-midia">{t("Foto ou vídeo")}</Label>
              <Input
                id="publicacao-midia"
                type="file"
                accept="image/jpeg,image/png,video/mp4,video/quicktime"
                disabled={enviando}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void enviarArquivo(f);
                }}
              />
              {enviando ? <p className="text-xs text-muted-foreground">{t("Enviando o arquivo…")}</p> : null}
              {midia ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  {midia.tipo === "video" ? t("Vídeo pronto.") : t("Foto pronta.")}
                  <button type="button" className="underline" onClick={() => setMidia(null)}>
                    {t("Tirar")}
                  </button>
                </p>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="publicacao-data">{t("Dia")}</Label>
                <Input id="publicacao-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="publicacao-hora">{t("Hora")}</Label>
                <Input id="publicacao-hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
              </div>
            </div>
            {problema ? <p className="text-sm text-warning-fg">{problema}</p> : null}
          </div>
        )}

        <DialogFooter className="gap-2">
          {publicacao && editavel ? (
            <Button variant="outline" disabled={cancelar.isPending} onClick={() => cancelar.mutate()}>
              {t("Cancelar post")}
            </Button>
          ) : null}
          {editavel ? (
            <Button disabled={!!problema || enviando || salvar.isPending} onClick={() => salvar.mutate()} data-testid="publicacao-salvar">
              {publicacao ? t("Salvar") : t("Agendar")}
            </Button>
          ) : (
            <Button variant="outline" onClick={aoFechar}>
              {t("Fechar")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
