"use client";
/**
 * O CALENDÁRIO DE POSTS: o mês com o que vai sair (e o que saiu) nas páginas do Facebook e nos Instagrams
 * conectados. Tocar num dia abre um post novo naquele dia; tocar num post mostra o resultado em cada conta e, se
 * ainda não saiu, deixa mudar ou cancelar. Quem publica é o servidor (`api/v1/cron/publicacoes`), nunca esta tela.
 *
 * Pinterest e Kwai (0995): o Pinterest conecta pelo consentimento e publica pin de foto na pasta escolhida; o Kwai
 * não tem API, então na hora marcada o post mostra o vídeo e a legenda para postar no celular e o botão "Postei".
 */
import { useEffect, useMemo, useState } from "react";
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
import { copyToClipboard } from "@/lib/clipboard";
import { LIMITES_DO_PINTEREST, problemaDaPublicacao, type Formato } from "@/lib/publicacoes/regras";
import { CaretLeft, CaretRight, Copy, DownloadSimple, FacebookLogo, InstagramLogo, PinterestLogo, Plus, TiktokLogo, Trash, VideoCamera } from "@/lib/ui/icons";

type Rede = "facebook" | "instagram" | "pinterest" | "kwai" | "tiktok";

interface Detalhes {
  pinterest: { titulo: string; link: string; alt: string } | null;
  pastas: Record<string, string>;
}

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
  resultado: Record<string, { rede: Rede; id?: string; link?: string | null; erro?: string; container?: string; manual?: "pendente"; caixa?: boolean }>;
  detalhes?: Partial<Detalhes> | null;
  midia_url?: string | null;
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
  if (status === "parcial" || status === "processando" || status === "publicando" || status === "a_postar") return "warning";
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
      a_postar: t("Falta postar"),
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

      <OutrasVitrines contas={contas} />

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
  if (rede === "instagram") return <InstagramLogo className="size-4" aria-hidden />;
  if (rede === "pinterest") return <PinterestLogo className="size-4" aria-hidden />;
  if (rede === "kwai") return <VideoCamera className="size-4" aria-hidden />;
  if (rede === "tiktok") return <TiktokLogo className="size-4" aria-hidden />;
  return <FacebookLogo className="size-4" aria-hidden />;
}

/** O que volta do consentimento do Pinterest (`?conectado=` ou `?erro=`), dito uma vez e tirado da URL. */
function useAvisoDaVolta() {
  const t = useT();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const conectado = q.get("conectado");
    const erro = q.get("erro");
    if (!conectado && !erro) return;
    if (conectado === "pinterest") toast.success(t("Pinterest conectado. Já dá para agendar pins."));
    if (conectado === "tiktok") toast.success(t("TikTok conectado. Na hora marcada o vídeo chega na caixa de entrada do app."));
    if (erro === "tiktok_nao_configurado") toast.error(t("O TikTok ainda não está configurado nesta instalação (faltam TIKTOK_CLIENT_KEY e TIKTOK_CLIENT_SECRET)."));
    else if (erro === "tiktok_recusado") toast.error(t("A conexão com o TikTok foi cancelada."));
    else if (erro?.startsWith("tiktok_")) toast.error(t("Não deu para conectar o TikTok. Tente de novo."));
    if (erro === "pinterest_nao_configurado") toast.error(t("O Pinterest ainda não está configurado nesta instalação (faltam PINTEREST_APP_ID e PINTEREST_APP_SECRET)."));
    else if (erro === "pinterest_recusado") toast.error(t("A conexão com o Pinterest foi cancelada."));
    else if (erro?.startsWith("pinterest_")) toast.error(t("Não deu para conectar o Pinterest. Tente de novo."));
    window.history.replaceState(null, "", window.location.pathname);
  }, [t]);
}

/** Pinterest e Kwai: conectar, adicionar e tirar (as páginas da Meta continuam em Conexões). */
function OutrasVitrines({ contas }: { contas: Conta[] }) {
  const t = useT();
  const qc = useQueryClient();
  useAvisoDaVolta();
  const [kwai, setKwai] = useState<string | null>(null);
  const outras = contas.filter((c) => c.rede === "pinterest" || c.rede === "kwai" || c.rede === "tiktok");
  const adicionar = useMutation({
    mutationFn: (nome: string) => apiClient.post("/api/v1/publicacoes/contas", { rede: "kwai", nome }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CHAVE });
      setKwai(null);
      toast.success(t("Kwai adicionado ao calendário."));
    },
    onError: showApiError,
  });
  const tirar = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/v1/publicacoes/contas/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: CHAVE }),
    onError: showApiError,
  });
  return (
    <Card className="flex flex-wrap items-center gap-2 p-3 text-sm" data-testid="outras-vitrines">
      {outras.map((c) => (
        <span key={c.id} className="flex items-center gap-1 rounded-md border border-border px-2 py-1">
          <IconeDaRede rede={c.rede} />
          {c.nome}
          {c.rede === "kwai" ? <span className="text-xs text-muted-foreground">({t("postar à mão")})</span> : null}
          <button type="button" aria-label={t("Tirar do calendário")} className="ml-1 text-muted-foreground hover:text-error-fg" disabled={tirar.isPending} onClick={() => tirar.mutate(c.id)}>
            <Trash className="size-3.5" />
          </button>
        </span>
      ))}
      <Button variant="outline" size="sm" asChild>
        <a href="/api/v1/pinterest/oauth/start" data-testid="conectar-pinterest">
          <PinterestLogo /> {outras.some((c) => c.rede === "pinterest") ? t("Reconectar Pinterest") : t("Conectar Pinterest")}
        </a>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href="/api/v1/tiktok/oauth/start" data-testid="conectar-tiktok">
          <TiktokLogo /> {outras.some((c) => c.rede === "tiktok") ? t("Reconectar TikTok") : t("Conectar TikTok")}
        </a>
      </Button>
      {kwai === null ? (
        <Button variant="outline" size="sm" onClick={() => setKwai("")} data-testid="adicionar-kwai">
          <VideoCamera /> {t("Adicionar Kwai")}
        </Button>
      ) : (
        <span className="flex items-center gap-1">
          <Input autoFocus className="h-8 w-48" placeholder={t("Nome ou @ no Kwai")} value={kwai} maxLength={200} onChange={(e) => setKwai(e.target.value)} />
          <Button size="sm" disabled={!kwai.trim() || adicionar.isPending} onClick={() => adicionar.mutate(kwai.trim())}>
            {t("Adicionar")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setKwai(null)}>
            {t("Cancelar")}
          </Button>
        </span>
      )}
      <span className="basis-full text-xs text-muted-foreground">
        {t("O Kwai não deixa publicar de fora: na hora marcada o post aparece aqui com o vídeo e a legenda para você postar no celular.")}
      </span>
    </Card>
  );
}

/** As pastas de uma conta do Pinterest, lidas na hora. */
function EscolhaDaPasta({ conta, valor, aoMudar }: { conta: Conta; valor: string; aoMudar: (v: string) => void }) {
  const t = useT();
  const pastas = useQuery({
    queryKey: ["publicacoes-pastas", conta.id],
    queryFn: () => apiClient.get<{ data: { pastas: { id: string; nome: string }[] } }>(`/api/v1/publicacoes/contas/${conta.id}/pastas`),
    staleTime: 60_000,
  });
  const lista = pastas.data?.data.pastas ?? [];
  return (
    <div className="space-y-1">
      <Label>{t("Pasta no Pinterest")} · {conta.nome}</Label>
      {pastas.isError ? <p className="text-xs text-error-fg">{t("Não deu para ler as pastas: reconecte o Pinterest.")}</p> : null}
      <Select value={valor} onValueChange={aoMudar} disabled={pastas.isLoading}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={pastas.isLoading ? t("Carregando as pastas…") : t("Escolha a pasta")} />
        </SelectTrigger>
        <SelectContent>
          {lista.map((b) => (
            <SelectItem key={b.id} value={b.id}>
              {b.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!pastas.isLoading && lista.length === 0 && !pastas.isError ? <p className="text-xs text-muted-foreground">{t("Crie uma pasta no Pinterest primeiro.")}</p> : null}
    </div>
  );
}

/** Kwai na hora: baixar o vídeo, copiar a legenda, postar no celular e marcar. */
function PostarNoKwai({ publicacao, conta, caixa }: { publicacao: Publicacao; conta: string; caixa: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [link, setLink] = useState("");
  const postei = useMutation({
    mutationFn: () => apiClient.post(`/api/v1/publicacoes/${publicacao.id}/postei`, { conta, link: link.trim() || null }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CHAVE });
      toast.success(t("Marcado como postado."));
    },
    onError: showApiError,
  });
  return (
    <div className="mt-1 space-y-2" data-testid="postar-no-kwai">
      <p className="text-warning-fg">
        {caixa
          ? t("O vídeo já está na caixa de entrada do TikTok: abra o app, cole a legenda e publique.")
          : t("Hora de postar no Kwai: baixe o vídeo, copie a legenda e poste pelo celular.")}
      </p>
      <div className="flex flex-wrap gap-2">
        {publicacao.midia_url && !caixa ? (
          <Button size="sm" variant="outline" asChild>
            <a href={publicacao.midia_url} download target="_blank" rel="noopener noreferrer">
              <DownloadSimple /> {t("Baixar o vídeo")}
            </a>
          </Button>
        ) : null}
        {publicacao.texto ? (
          <Button size="sm" variant="outline" onClick={() => void copyToClipboard(publicacao.texto).then((ok) => (ok ? toast.success(t("Legenda copiada.")) : toast.error(t("Não deu para copiar."))))}>
            <Copy /> {t("Copiar a legenda")}
          </Button>
        ) : null}
      </div>
      <Input placeholder={caixa ? t("Link do post no TikTok (opcional)") : t("Link do post no Kwai (opcional)")} value={link} onChange={(e) => setLink(e.target.value)} />
      <Button size="sm" disabled={postei.isPending} onClick={() => postei.mutate()}>
        {t("Postei")}
      </Button>
    </div>
  );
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
  const [pin, setPin] = useState({ titulo: publicacao?.detalhes?.pinterest?.titulo ?? "", link: publicacao?.detalhes?.pinterest?.link ?? "", alt: publicacao?.detalhes?.pinterest?.alt ?? "" });
  const [pastas, setPastas] = useState<Record<string, string>>(publicacao?.detalhes?.pastas ?? {});
  const redes = [...new Set(contas.filter((c) => escolhidas.includes(c.id)).map((c) => c.rede))];
  const pinterestEscolhidos = contas.filter((c) => c.rede === "pinterest" && escolhidas.includes(c.id));
  const problema =
    problemaDaPublicacao({ formato, texto, midia: midia ? { tipo: midia.tipo, mime: midia.mime } : null, redes, pinterest: redes.includes("pinterest") ? pin : null }) ??
    (pinterestEscolhidos.some((c) => !pastas[c.id]) ? t("Escolha a pasta do Pinterest.") : null);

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
      const detalhes = redes.includes("pinterest")
        ? { pinterest: pin, pastas: Object.fromEntries(pinterestEscolhidos.map((c) => [c.id, pastas[c.id]!])) }
        : { pinterest: null, pastas: {} };
      const corpo = { texto, formato, midia, contas: escolhidas, detalhes, agendado_para: new Date(`${data}T${hora}`).toISOString() };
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
                    {r?.manual === "pendente" && !r.id ? <PostarNoKwai publicacao={publicacao} conta={id} caixa={!!r.caixa} /> : null}
                    {r?.id === "manual" ? <p className="text-muted-foreground">{t("Postado à mão.")}</p> : null}
                    {!r?.erro && !r?.id && !r?.manual ? <p className="text-muted-foreground">{r?.container ? t("O Instagram está processando o vídeo.") : t("Ainda não saiu.")}</p> : null}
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
            {redes.includes("pinterest") ? (
              <div className="space-y-3 rounded-md border border-border p-3" data-testid="campos-do-pin">
                <div className="space-y-1">
                  <Label htmlFor="pin-titulo">{t("Título do pin")}</Label>
                  <Input id="pin-titulo" maxLength={LIMITES_DO_PINTEREST.titulo} value={pin.titulo} onChange={(e) => setPin({ ...pin, titulo: e.target.value })} />
                  <p className="text-xs text-muted-foreground">{t("No Pinterest, o texto acima vira a descrição do pin.")}</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pin-link">{t("Link do pin")}</Label>
                  <Input id="pin-link" placeholder="https://" value={pin.link} onChange={(e) => setPin({ ...pin, link: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pin-alt">{t("Texto alternativo")}</Label>
                  <Input id="pin-alt" maxLength={LIMITES_DO_PINTEREST.alt} value={pin.alt} onChange={(e) => setPin({ ...pin, alt: e.target.value })} />
                </div>
                {pinterestEscolhidos.map((c) => (
                  <EscolhaDaPasta key={c.id} conta={c} valor={pastas[c.id] ?? ""} aoMudar={(v) => setPastas((x) => ({ ...x, [c.id]: v }))} />
                ))}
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
