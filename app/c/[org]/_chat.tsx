"use client";
/**
 * O CHAT DA ÁREA, com cara de WhatsApp e a tela inteira: a seta de voltar, a foto e o nome de quem atende no topo
 * ("online", "digitando…"), balões com hora e os tiques de lida, separador de dia, foto, áudio com o player de bolinha
 * e velocidade (1×, 1,5×, 2×), o Pix com "Copiar código", e embaixo o campo com foto e gravação de áudio. Depois que
 * ela escreve, o convite para ligar o aviso de resposta (`AvisoDiario noChat`) — é ele que a traz de volta ao app.
 *
 * A conversa é a MESMA do WhatsApp (`lib/area-do-cliente/chat.ts`): o que ela escreve aqui entra no Desk e
 * o agente responde aqui. Enquanto a aba está à vista, busca a cada 3 segundos (e marca como lido); com a
 * aba escondida ou o celular em outra tela, a cada 20. A cada busca conta as respostas entregues aqui que ela não
 * viu (`EVENTO_NAO_LIDAS`), o número verde da barra de abas.
 */
import * as React from "react";
import { EVENTO_CONVERSA_ENVIADA } from "@/lib/area-do-cliente/ritual";
import { ArrowLeft, ArrowUp, Camera, Check, CheckCheck, Copy, FileText, Mic, Pause, Play, Square, Trash2, TriangleAlert } from "@/components/area/icones";

import type { MensagemDoChat } from "@/lib/area-do-cliente/chat";
import { EVENTO_NAO_LIDAS, naoLidasNoApp, ondePedirAvisoNoChat, ondePedirEmailNoChat, temConversaDeAntes } from "@/lib/area-do-cliente/nao-lidas";
import { copyToClipboard } from "@/lib/clipboard";
import { randomId } from "@/lib/random-id";

import { EVENTO_DE_ABA, IrParaAba } from "./_abas";
import { AvisoDiario, type TextosDoAviso } from "./_aviso";
import { EmailDoCliente, type TextosDaArea } from "./_client";
import type { TextosDoInstalar } from "./_app-no-celular";

/** Textos já traduzidos no servidor (`_textos.ts`). */
export interface TextosDoChat {
  online: string;
  digitando: string;
  escrevaAqui: string;
  enviar: string;
  gravarAudio: string;
  gravando: string;
  pararEEnviar: string;
  cancelar: string;
  mandarFoto: string;
  copiarCodigo: string;
  codigoCopiado: string;
  codigoPix: string;
  chavePix: string;
  copiarChave: string;
  chaveCopiada: string;
  hoje: string;
  ontem: string;
  voce: string;
  semConversa: string;
  comeceAqui: string;
  naoFoiPossivel: string;
  semConexao: string;
  microfoneNegado: string;
  naoEnviada: string;
  /** O anexo que não subiu fica no balão, com o arquivo guardado, até ela tentar de novo ou descartar. */
  tentarDeNovo: string;
  descartar: string;
  enviandoAnexo: string;
  transcricao: string;
  voltar: string;
  ouvir: string;
  pausar: string;
  velocidade: string;
  /** O pedido do aviso dentro do chat, um balão da guia: "Quer que eu te avise quando responder?". */
  avisoTitulo: string;
  avisoConvite: string;
  /** O botão do pedido: "Sim, me avise". */
  avisoSim: string;
  /** O documento da guia sem nome legível: "Material em PDF" (o mesmo rótulo da aba do trabalho). */
  materialEmPdf: string;
  /** O recado fixo do topo para quem já conversava antes do app: a história veio junto. */
  conversaDeAntes: string;
}

/** Um anexo saindo: aparece na hora, com a prévia e o progresso, e se falhar continua ali com o arquivo. */
interface AnexoSaindo {
  chave: string;
  blob: Blob;
  nome: string;
  tipo: "imagem" | "video" | "audio" | "documento";
  url: string;
  progresso: number;
  falhou: boolean;
}

const tipoDoAnexo = (blob: Blob): AnexoSaindo["tipo"] =>
  blob.type.startsWith("image/") ? "imagem" : blob.type.startsWith("video/") ? "video" : blob.type.startsWith("audio/") ? "audio" : "documento";

/** POST com o progresso da subida (o `fetch` não dá). Resolve com a resposta, ou rejeita quando a rede cai. */
/** Leitura do navegador sem evento para assinar: é relida a cada render, e o chat re-renderiza a cada consulta de mensagens. */
const semAssinatura = () => () => {};

function postarComProgresso(url: string, form: FormData, progresso: (fracao: number) => void): Promise<{ ok: boolean; json: unknown }> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.withCredentials = true;
    x.upload.onprogress = (ev) => ev.lengthComputable && progresso(ev.loaded / ev.total);
    x.onload = () => {
      let json: unknown = null;
      try {
        json = JSON.parse(x.responseText);
      } catch {}
      resolve({ ok: x.status >= 200 && x.status < 300, json });
    };
    x.onerror = () => reject(new Error("rede"));
    x.send(form);
  });
}

function BalaoSaindo({ a, tc, tentar, descartar, aoCarregar }: { a: AnexoSaindo; tc: TextosDoChat; tentar: () => void; descartar: () => void; aoCarregar?: () => void }) {
  return (
    <div className="flex justify-end" data-testid="area-chat-anexo-saindo">
      <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#1e3a2c] px-2.5 py-1.5 text-[15px] text-[#e9f7ee] shadow-sm">
        <div className="relative">
          {a.tipo === "imagem" ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local do arquivo escolhido
            <img src={a.url} alt="" onLoad={aoCarregar} className={`mb-1 max-h-72 w-full rounded-xl object-cover ${a.falhou ? "opacity-60" : ""}`} />
          ) : a.tipo === "audio" ? (
            <AudioDoChat src={a.url} tc={tc} />
          ) : (
            <p className="mb-1 inline-flex items-center gap-1.5">
              <FileText className="size-4 shrink-0" aria-hidden />
              <span className="break-all">{a.nome}</span>
            </p>
          )}
        </div>
        {a.falhou ? (
          <div className="mt-1 flex items-center justify-end gap-2 text-[13px]">
            <TriangleAlert className="size-3.5 text-[#f3a493]" aria-hidden />
            <span className="text-[#f3a493]">{tc.naoEnviada}</span>
            <button type="button" onClick={tentar} className="min-h-11 rounded-full bg-[#e7d9b8] px-3 font-semibold text-[#0f231e] active:scale-95" data-testid="area-chat-anexo-tentar">
              {tc.tentarDeNovo}
            </button>
            <button type="button" onClick={descartar} className="min-h-11 px-2 underline opacity-80">
              {tc.descartar}
            </button>
          </div>
        ) : (
          <div className="mt-1 flex items-center justify-end gap-2 text-[11px] opacity-80" role="status">
            <span>
              {tc.enviandoAnexo} {Math.round(a.progresso * 100)}%
            </span>
            <span className="h-1 w-16 overflow-hidden rounded-full bg-white/15" aria-hidden>
              <span className="block h-full bg-[#8fd6a8] transition-[width] duration-200" style={{ width: `${a.progresso * 100}%` }} />
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/** As velocidades do áudio, na ordem do toque (como no WhatsApp). */
export const VELOCIDADES = [1, 1.5, 2] as const;
export function proximaVelocidade(atual: number): number {
  const i = VELOCIDADES.indexOf(atual as (typeof VELOCIDADES)[number]);
  return VELOCIDADES[(i + 1) % VELOCIDADES.length]!;
}
// A última escolhida vale para o próximo áudio desta visita, como no WhatsApp.
let velocidadeDaVisita = 1;

function minutos(s: number): string {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** O áudio de bolinha: tocar/pausar, a barra para arrastar, o tempo e a velocidade. Um áudio toca por vez. */
function AudioDoChat({ src, tc }: { src: string; tc: TextosDoChat }) {
  const ref = React.useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = React.useState(false);
  const [pos, setPos] = React.useState(0);
  const [dur, setDur] = React.useState(0);
  const [vel, setVel] = React.useState(velocidadeDaVisita);
  // O webm gravado no navegador chega sem duração (Infinity) até tocar inteiro: aí a barra espera.
  const total = Number.isFinite(dur) && dur > 0 ? dur : 0;

  const alternar = () => {
    const a = ref.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    document.querySelectorAll<HTMLAudioElement>("[data-testid=area-chat-audio] audio").forEach((o) => o !== a && o.pause());
    a.playbackRate = vel;
    void a.play().catch(() => setTocando(false));
  };
  const trocarVelocidade = () => {
    const v = proximaVelocidade(vel);
    velocidadeDaVisita = v;
    setVel(v);
    if (ref.current) ref.current.playbackRate = v;
  };

  return (
    <div className="my-1 flex w-64 max-w-full items-center gap-2" data-testid="area-chat-audio">
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onPlay={(e) => {
          e.currentTarget.playbackRate = vel;
          setTocando(true);
        }}
        onPause={() => setTocando(false)}
        onEnded={() => {
          setTocando(false);
          setPos(0);
        }}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
        onDurationChange={(e) => setDur(e.currentTarget.duration)}
      />
      <button
        type="button"
        onClick={alternar}
        aria-label={tocando ? tc.pausar : tc.ouvir}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#e7d9b8] text-[#0f231e] active:scale-95"
        data-testid="area-chat-audio-tocar"
      >
        {tocando ? <Pause className="size-5" weight="fill" aria-hidden /> : <Play className="size-5 translate-x-px" weight="fill" aria-hidden />}
      </button>
      <input
        type="range"
        min={0}
        max={total || 1}
        step={0.1}
        value={total ? Math.min(pos, total) : 0}
        disabled={!total}
        onChange={(e) => {
          const t = Number(e.target.value);
          if (ref.current) ref.current.currentTime = t;
          setPos(t);
        }}
        aria-label={`${minutos(pos)} / ${total ? minutos(total) : "–"}`}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-[#e7d9b8]"
      />
      <span className="w-9 shrink-0 text-right text-[11px] tabular-nums opacity-70">{minutos(tocando || pos > 0 || !total ? pos : total)}</span>
      <button
        type="button"
        onClick={trocarVelocidade}
        aria-label={`${tc.velocidade}: ${vel}×`}
        className="h-7 min-w-11 shrink-0 rounded-full bg-white/10 px-2 text-[12px] font-semibold tabular-nums active:scale-95"
        data-testid="area-chat-audio-velocidade"
      >
        {String(vel).replace(".", ",")}×
      </button>
    </div>
  );
}

const VISIVEL_MS = 3_000;
const ESCONDIDO_MS = 20_000;
const LINK = /(https?:\/\/[^\s]+)/g;

/** O negrito do WhatsApp (`*assim*`, sem espaço colado aos asteriscos), que o agente escreve para os dois canais. */
const NEGRITO = /\*([^\s*](?:[^*\n]*[^\s*])?)\*/g;

function ComNegrito({ texto }: { texto: string }) {
  const partes = texto.split(NEGRITO);
  return <>{partes.map((p, i) => (i % 2 === 1 ? <strong key={i} className="font-semibold">{p}</strong> : <React.Fragment key={i}>{p}</React.Fragment>))}</>;
}

/** O texto com os links tocáveis e o negrito. */
function ComLinks({ texto }: { texto: string }) {
  const partes = texto.split(LINK);
  return (
    <>
      {partes.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="break-all text-[#9cc9ff] underline underline-offset-2">
            {p}
          </a>
        ) : (
          <ComNegrito key={i} texto={p} />
        ),
      )}
    </>
  );
}

function Tiques({ status }: { status: MensagemDoChat["status"] }) {
  if (status === "falhou") return <TriangleAlert className="size-3.5 text-[#f3a493]" aria-hidden />;
  if (status === "enviada") return <Check className="size-3.5 opacity-70" aria-hidden />;
  return <CheckCheck className={`size-3.5 ${status === "lida" ? "text-[#53bdeb]" : "opacity-70"}`} aria-hidden />;
}

function CartaoDoPix({ codigo, chave, tc }: { codigo: string; chave: boolean; tc: TextosDoChat }) {
  const [copiado, setCopiado] = React.useState(false);
  return (
    <div className="mt-1.5 rounded-xl border border-white/10 bg-black/20 p-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#e7d9b8]">{chave ? tc.chavePix : tc.codigoPix}</p>
      <p className={chave ? "mt-1 break-all font-mono text-[15px] tracking-wide" : "mt-1 line-clamp-2 break-all font-mono text-[11px] opacity-70"}>{codigo}</p>
      <button
        type="button"
        onClick={() => {
          void copyToClipboard(codigo).then((ok) => {
            if (!ok) return;
            setCopiado(true);
            window.setTimeout(() => setCopiado(false), 2_500);
          });
        }}
        className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#e7d9b8] text-sm font-semibold text-[#0f231e] active:scale-95"
        data-testid="area-chat-copiar-pix"
      >
        {copiado ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copiado ? (chave ? tc.chaveCopiada : tc.codigoCopiado) : chave ? tc.copiarChave : tc.copiarCodigo}
      </button>
    </div>
  );
}

function Balao({ m, hora, tc }: { m: MensagemDoChat; hora: string; tc: TextosDoChat }) {
  const minha = m.de === "voce";
  return (
    <div className={`flex ${minha ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-2.5 py-1.5 text-[15px] leading-snug shadow-sm ${
          minha ? "rounded-tr-sm bg-[#1e3a2c] text-[#e9f7ee]" : "rounded-tl-sm border border-white/10 bg-[#134238] text-[#f6f0e4]"
        }`}
        data-testid={`area-chat-balao-${m.de}`}
      >
        {m.tipo === "imagem" && m.midia ? (
          <a href={m.midia} target="_blank" rel="noopener noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element -- endereço assinado do bucket, de vida curta */}
            <img src={m.midia} alt="" loading="lazy" className="mb-1 max-h-72 w-full rounded-xl object-cover" />
          </a>
        ) : null}
        {m.tipo === "video" && m.midia ? <video src={m.midia} controls preload="metadata" className="mb-1 max-h-72 w-full rounded-xl" /> : null}
        {m.tipo === "audio" && m.midia ? <AudioDoChat src={m.midia} tc={tc} /> : null}
        {m.tipo === "documento" && m.midia ? (
          <a href={m.midia} target="_blank" rel="noopener noreferrer" className="mb-1 inline-flex items-center gap-1.5 text-[#9cc9ff] underline">
            <FileText className="size-4 shrink-0" aria-hidden />
            {m.texto || (minha ? "PDF" : tc.materialEmPdf)}
          </a>
        ) : null}
        {m.texto && m.tipo !== "documento" ? (
          <p className="whitespace-pre-line break-words">
            <ComLinks texto={m.texto} />
          </p>
        ) : null}
        {m.transcricao ? (
          <details className="mt-1 text-[13px] opacity-80">
            <summary className="cursor-pointer text-[12px] opacity-80">{tc.transcricao}</summary>
            <p className="mt-1 whitespace-pre-line">{m.transcricao}</p>
          </details>
        ) : null}
        {m.pix ? <CartaoDoPix codigo={m.pix} chave={m.pixEhChave} tc={tc} /> : null}
        <span className="mt-0.5 flex items-center justify-end gap-1 text-[11px] opacity-60">
          {m.status === "falhou" && minha ? tc.naoEnviada : null}
          <time dateTime={m.quando}>{hora}</time>
          {minha ? <Tiques status={m.status} /> : null}
        </span>
      </div>
    </div>
  );
}

export function ChatDaArea({
  slug,
  inicial,
  podeEscrever,
  guia,
  empresa,
  idioma,
  fuso,
  tc,
  sugestoes = [],
  aviso = null,
  guardarAcesso = null,
  peloAnuncio = null,
}: {
  slug: string;
  inicial: MensagemDoChat[];
  /** Há uma conversa (num número ligado) para a mensagem entrar. */
  podeEscrever: boolean;
  guia: { foto: string | null; nome: string | null };
  empresa: string;
  idioma: string;
  fuso: string;
  tc: TextosDoChat;
  /** Perguntas prontas para tocar e mandar ("O que está no seu coração?"), até ela escrever a primeira. */
  sugestoes?: string[];
  /** O aviso de resposta no celular (null quando a empresa não tem aviso). */
  aviso?: { ta: TextosDoAviso; hora: number; ti?: TextosDoInstalar } | null;
  /** Quem ainda não tem e-mail: o pedido de guardar o acesso, depois da primeira resposta pelo app (`pedeEmailNoChat`). */
  guardarAcesso?: { tx: TextosDaArea; cor: string; google: boolean } | null;
  /**
   * Quem chegou pelo anúncio e ainda não tem sessão (`/c/<org>/conversa`): a primeira mensagem vai para a rota que
   * cria a ficha e a sessão, com o clique do anúncio; até lá não há o que buscar, nem por onde subir foto ou áudio.
   */
  peloAnuncio?: { clique: Record<string, string>; frase?: string; pixel?: string | null } | null;
}) {
  const voltar = React.useContext(IrParaAba);
  const [mensagens, setMensagens] = React.useState<MensagemDoChat[]>(inicial);
  const [digitando, setDigitando] = React.useState(false);
  const [agora, setAgora] = React.useState<number | null>(null);
  const [texto, setTexto] = React.useState(peloAnuncio?.frase ?? "");
  const [semSessao, setSemSessao] = React.useState(peloAnuncio !== null);
  const semSessaoAgora = React.useRef(peloAnuncio !== null);
  // O pixel do site na página do anúncio: PageView ao abrir e Lead na primeira mensagem (o servidor manda o mesmo id).
  const pixelDoAnuncio = peloAnuncio?.pixel ?? null;
  React.useEffect(() => {
    if (!pixelDoAnuncio || !/^\d{8,20}$/.test(pixelDoAnuncio)) return;
    // O trecho padrão da Meta, o mesmo do quiz (`quiz/[tipo]/_quiz.tsx`); o id é só dígitos, conferido acima.
    const script = document.createElement("script");
    script.textContent = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelDoAnuncio}');fbq('track','PageView');`;
    document.head.appendChild(script);
  }, [pixelDoAnuncio]);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [gravando, setGravando] = React.useState<{ desde: number } | null>(null);
  const [segundos, setSegundos] = React.useState(0);
  const raiz = React.useRef<HTMLElement>(null);
  const lista = React.useRef<HTMLDivElement>(null);
  const gravador = React.useRef<{ rec: MediaRecorder; pedacos: Blob[]; cancelado: boolean } | null>(null);
  const foto = React.useRef<HTMLInputElement>(null);
  const colado = React.useRef(true);
  const [escreveu, setEscreveu] = React.useState(false);

  const api = `/api/v1/area/publica/${slug}/chat`;

  // À vista = a aba Conversa aberta e a página na frente. É o que diz se ela está "olhando". (O chat é `fixed`, e
  // `offsetParent` de elemento fixo é sempre null: quem diz se a aba está escondida é ter caixa desenhada.)
  const aVista = React.useCallback(() => document.visibilityState === "visible" && (raiz.current?.getClientRects().length ?? 0) > 0, []);

  // O teclado do celular encolhe a tela visível, não a página: o chat acompanha a parte visível, e o campo não some
  // atrás do teclado (iPhone).
  const [tela, setTela] = React.useState<{ altura: number; topo: number } | null>(null);
  React.useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const medir = () => setTela({ altura: vv.height, topo: vv.offsetTop });
    medir();
    vv.addEventListener("resize", medir);
    vv.addEventListener("scroll", medir);
    return () => {
      vv.removeEventListener("resize", medir);
      vv.removeEventListener("scroll", medir);
    };
  }, []);

  // As respostas daqui que ela não viu viram o número da aba Conversa.
  React.useEffect(() => {
    window.dispatchEvent(new CustomEvent<number>(EVENTO_NAO_LIDAS, { detail: naoLidasNoApp(mensagens) }));
  }, [mensagens]);

  const buscar = React.useCallback(async () => {
    if (semSessaoAgora.current) return setAgora(Date.now());
    try {
      const res = await fetch(`${api}${aVista() ? "?visto=1" : ""}`, { credentials: "same-origin", cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { data?: { mensagens: MensagemDoChat[]; digitando: boolean } } | null;
      if (res.ok && json?.data) {
        setMensagens(json.data.mensagens);
        setDigitando(json.data.digitando);
      }
      setAgora(Date.now());
    } catch {
      // Sem rede agora: tenta de novo na próxima volta.
    }
  }, [api, aVista]);

  React.useEffect(() => {
    let vivo = true;
    let id = 0;
    // Cada recomeço abre uma volta nova; a que estava no meio de uma busca vê que ficou velha e não agenda outra.
    let geracao = 0;
    const volta = async (g: number) => {
      await buscar();
      if (vivo && g === geracao) id = window.setTimeout(() => void volta(g), aVista() ? VISIVEL_MS : ESCONDIDO_MS);
    };
    const recomecar = () => {
      window.clearTimeout(id);
      void volta(++geracao);
    };
    recomecar();
    // Voltou para a página: busca na hora, sem esperar a volta.
    const aoVoltar = () => {
      if (document.visibilityState === "visible") recomecar();
    };
    // Abriu a aba Conversa: escondida, a volta era de 20 s — a busca vem na hora (e marca como lidas, e o número da
    // aba some), e daí em diante no ritmo de quem está olhando. Depois do desenho, para o chat já estar à vista.
    const aoTrocarDeAba = (e: Event) => {
      if ((e as CustomEvent<string>).detail === "conversa") window.setTimeout(recomecar, 0);
    };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener(EVENTO_DE_ABA, aoTrocarDeAba);
    return () => {
      vivo = false;
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener(EVENTO_DE_ABA, aoTrocarDeAba);
    };
  }, [buscar, aVista]);

  // Desce para a última mensagem quando chega uma nova — se ela não subiu para reler. O anexo que está
  // saindo conta (22/12/2026: a foto entrava abaixo da tela e o "Tentar de novo" ficava escondido), e a
  // prévia desce de novo quando termina de carregar, porque a imagem só ganha altura depois.
  const descerSeColado = React.useCallback(() => {
    const el = lista.current;
    if (el && colado.current) el.scrollTop = el.scrollHeight;
  }, []);

  React.useEffect(() => {
    if (!gravando) return;
    const id = window.setInterval(() => setSegundos(Math.floor((Date.now() - gravando.desde) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [gravando]);

  const acrescentar = (m: MensagemDoChat) => {
    colado.current = true;
    setMensagens((lista) => (lista.some((x) => x.id === m.id) ? lista : [...lista, m]));
    window.dispatchEvent(new Event(EVENTO_CONVERSA_ENVIADA));
  };

  const mandarTexto = async (pronto?: string) => {
    const corpo = (pronto ?? texto).trim();
    if (!corpo || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const primeira = semSessaoAgora.current && peloAnuncio !== null;
      const evento = primeira && pixelDoAnuncio ? `ap-${randomId()}` : null;
      if (evento) (window as unknown as { fbq?: (...a: unknown[]) => void }).fbq?.("track", "Lead", {}, { eventID: evento });
      const res = await fetch(primeira ? `/api/v1/area/publica/${slug}/conversa` : api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(primeira ? { texto: corpo, clique: peloAnuncio.clique, ...(evento ? { evento } : {}) } : { texto: corpo }),
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as { data?: MensagemDoChat; error?: { message?: string } } | null;
      // A sessão nasce com a primeira mensagem (o cookie volta na resposta, até quando o envio falha depois da ficha).
      if (primeira && res.headers.get("x-area-sessao") === "1") {
        semSessaoAgora.current = false;
        setSemSessao(false);
      }
      if (res.ok && json?.data) {
        acrescentar(json.data);
        if (pronto === undefined) setTexto("");
        setEscreveu(true);
        setDigitando(true);
      } else setErro(json?.error?.message ?? tc.naoFoiPossivel);
    } catch {
      setErro(tc.semConexao);
    }
    setEnviando(false);
  };

  // O anexo aparece na hora, como no WhatsApp; se a subida falhar, o balão fica com o arquivo e o "tentar de novo" —
  // a foto escolhida e o áudio gravado nunca se perdem por uma queda de internet.
  const [saindo, setSaindo] = React.useState<AnexoSaindo[]>([]);
  const estadoDosAnexos = saindo.map((a) => `${a.chave}:${a.falhou ? 1 : 0}`).join();
  React.useEffect(descerSeColado, [mensagens.length, digitando, estadoDosAnexos, descerSeColado]);
  const seq = React.useRef(0);
  const mudarAnexo = (chave: string, mudar: Partial<AnexoSaindo>) => setSaindo((l) => l.map((x) => (x.chave === chave ? { ...x, ...mudar } : x)));
  const tirarAnexo = (a: AnexoSaindo) => {
    URL.revokeObjectURL(a.url);
    setSaindo((l) => l.filter((x) => x.chave !== a.chave));
  };
  const subirAnexo = async (a: AnexoSaindo) => {
    setErro(null);
    mudarAnexo(a.chave, { falhou: false, progresso: 0 });
    try {
      const form = new FormData();
      form.append("arquivo", a.blob, a.nome);
      const r = await postarComProgresso(`${api}/arquivo`, form, (f) => mudarAnexo(a.chave, { progresso: f }));
      const json = r.json as { data?: MensagemDoChat; error?: { message?: string } } | null;
      if (r.ok && json?.data) {
        tirarAnexo(a);
        acrescentar(json.data);
        setDigitando(true);
        return;
      }
      setErro(json?.error?.message ?? tc.naoFoiPossivel);
    } catch {
      setErro(tc.semConexao);
    }
    mudarAnexo(a.chave, { falhou: true });
  };
  const mandarArquivo = (arquivo: Blob, nome: string) => {
    colado.current = true;
    seq.current += 1;
    const a: AnexoSaindo = { chave: `${seq.current}-${nome}`, blob: arquivo, nome, tipo: tipoDoAnexo(arquivo), url: URL.createObjectURL(arquivo), progresso: 0, falhou: false };
    setSaindo((l) => [...l, a]);
    return subirAnexo(a);
  };

  const comecarGravacao = async () => {
    setErro(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErro(tc.microfoneNegado);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // O Safari do iPhone grava em mp4; os outros, em webm.
      const tipo = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "";
      const rec = tipo ? new MediaRecorder(stream, { mimeType: tipo }) : new MediaRecorder(stream);
      const estado = { rec, pedacos: [] as Blob[], cancelado: false };
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) estado.pedacos.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setGravando(null);
        setSegundos(0);
        if (estado.cancelado || estado.pedacos.length === 0) return;
        const mime = (rec.mimeType || "audio/webm").split(";")[0]!;
        const blob = new Blob(estado.pedacos, { type: mime });
        void mandarArquivo(blob, `audio.${mime.includes("mp4") ? "m4a" : "webm"}`);
      };
      gravador.current = estado;
      rec.onstart = () => setGravando({ desde: Date.now() });
      rec.start();
    } catch {
      setErro(tc.microfoneNegado);
    }
  };

  const pararGravacao = (cancelar: boolean) => {
    const g = gravador.current;
    if (!g) return;
    g.cancelado = cancelar;
    if (g.rec.state !== "inactive") g.rec.stop();
    gravador.current = null;
  };

  const hora = (iso: string) => new Intl.DateTimeFormat(idioma, { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const dia = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  // "Hoje"/"Ontem" pelo relógio da última busca (o render não lê o relógio); antes dela, a data por extenso.
  const hojeDia = agora === null ? null : dia(new Date(agora).toISOString());
  const ontemDia = agora === null ? null : dia(new Date(agora - 86_400_000).toISOString());
  const nomeDoDia = (iso: string) => {
    const d = dia(iso);
    if (d === hojeDia) return tc.hoje;
    if (d === ontemDia) return tc.ontem;
    return new Intl.DateTimeFormat(idioma, { timeZone: fuso, day: "2-digit", month: "long" }).format(new Date(iso));
  };

  const nome = guia.nome?.trim() || empresa;
  // O pedido do aviso entra embaixo da última fala dela ou da última resposta que chegou pelo app (a que vier depois).
  const ondePedirAviso = aviso ? ondePedirAvisoNoChat(mensagens) : -1;
  // Um pedido por vez: o de e-mail só depois de o aviso de resposta estar decidido (ligado, negado ou sem suporte).
  const avisoDecidido = React.useSyncExternalStore(
    semAssinatura,
    () => !aviso || typeof Notification === "undefined" || Notification.permission === "granted" || Notification.permission === "denied",
    () => false,
  );
  const ondeGuardarAcesso = guardarAcesso && avisoDecidido ? ondePedirEmailNoChat(mensagens) : -1;
  const mm = String(Math.floor(segundos / 60));
  const ss = String(segundos % 60).padStart(2, "0");

  return (
    <section
      ref={raiz}
      className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col bg-[#082a23]"
      style={tela ? { height: tela.altura, top: tela.topo } : undefined}
      data-testid="area-chat"
    >
      <div className="mx-auto flex h-full w-full max-w-xl flex-col overflow-hidden">
      {/* O topo: voltar e quem atende, como no WhatsApp. */}
      <header className="flex items-center gap-2 border-b border-white/10 bg-[#103a30] py-2 pl-1 pr-4" style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.5rem)" }}>
        {/* Quem chegou pelo anúncio ainda não tem para onde voltar; depois da primeira mensagem, volta para o app inteiro. */}
        {semSessao ? null : (
        <button
          type="button"
          onClick={() => (peloAnuncio ? window.location.assign(`/c/${slug}`) : voltar("hoje"))}
          aria-label={tc.voltar}
          title={tc.voltar}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#f6f0e4] hover:bg-white/5 active:scale-95"
          data-testid="area-chat-voltar"
        >
          <ArrowLeft className="size-6" aria-hidden />
        </button>
        )}
        {guia.foto ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto pública da guia
          <img src={guia.foto} alt="" className="size-10 rounded-full object-cover" />
        ) : (
          <span className="flex size-10 items-center justify-center rounded-full bg-[#113d33] text-lg">🌙</span>
        )}
        <div className="min-w-0">
          <p className="truncate font-semibold text-[#f6f0e4]">{nome}</p>
          <p className={`text-[12px] ${digitando ? "text-[#8fd6a8]" : "text-[#a9bfb0]"}`} aria-live="polite" data-testid="area-chat-presenca">
            {digitando ? tc.digitando : tc.online}
          </p>
        </div>
      </header>

      <div
        ref={lista}
        onScroll={(e) => {
          const el = e.currentTarget;
          colado.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3"
        aria-live="polite"
      >
        {mensagens.length === 0 ? <p className="mx-auto mt-10 max-w-xs text-center text-sm text-[#a9bfb0]">{tc.comeceAqui}</p> : null}
        {temConversaDeAntes(mensagens) ? (
          <div className="flex justify-center px-4 pb-1 pt-2" data-testid="area-chat-conversa-de-antes">
            <span className="max-w-xs rounded-xl bg-[#134238] px-3 py-1.5 text-center text-xs leading-snug text-[#e6d9a8]">{tc.conversaDeAntes}</span>
          </div>
        ) : null}
        {mensagens.flatMap((m, i) => {
          const anterior = mensagens[i - 1];
          const novoDia = !anterior || dia(anterior.quando) !== dia(m.quando);
          const linha = (
            <React.Fragment key={m.id}>
              {novoDia ? (
                <div className="flex justify-center py-2">
                  <span className="rounded-full bg-[#134238] px-3 py-1 text-[11px] font-medium text-[#c4d3c5]">{nomeDoDia(m.quando)}</span>
                </div>
              ) : null}
              <Balao m={m} hora={hora(m.quando)} tc={tc} />
              {i === mensagens.length - 1 && m.de === "empresa" && m.botoes ? (
                // Como os botões do WhatsApp: só na última mensagem, e tocar manda o título como a resposta dela.
                <div className="flex flex-wrap gap-2 px-1 pb-1 pt-2" data-testid="area-chat-botoes">
                  {m.botoes.map((b) => (
                    <button
                      key={b}
                      type="button"
                      disabled={enviando}
                      onClick={() => void mandarTexto(b)}
                      className="min-h-11 rounded-full border border-[#e7d9b8]/60 bg-[#134238] px-4 text-sm font-semibold text-[#e7d9b8] active:scale-95 disabled:opacity-40"
                    >
                      {b}
                    </button>
                  ))}
                </div>
              ) : null}
              {i === ondeGuardarAcesso && guardarAcesso ? (
                <div className="px-1 py-2" data-testid="area-chat-guardar-acesso">
                  <EmailDoCliente slug={slug} cor={guardarAcesso.cor} tx={guardarAcesso.tx} google={guardarAcesso.google} />
                </div>
              ) : null}
            </React.Fragment>
          );
          // Irmão com chave fixa: quando ela escreve de novo, o pedido MUDA de lugar sem remontar (nem recontar o funil).
          if (i !== ondePedirAviso || !aviso) return [linha];
          return [
            linha,
            <AvisoDiario
              key="pedido-do-aviso"
              slug={slug}
              ta={{ ...aviso.ta, titulo: tc.avisoTitulo, convite: tc.avisoConvite, contencao: "", ativar: tc.avisoSim, queroReceber: tc.avisoSim }}
              hora={aviso.hora}
              convidarJa
              ti={aviso.ti}
              noChat
              aoMudar={descerSeColado}
            />,
          ];
        })}
        {saindo.map((a) => (
          <BalaoSaindo key={a.chave} a={a} tc={tc} tentar={() => void subirAnexo(a)} descartar={() => tirarAnexo(a)} aoCarregar={descerSeColado} />
        ))}
        {digitando ? (
          <div className="flex justify-start">
            <span className="flex gap-1 rounded-2xl rounded-tl-sm border border-white/10 bg-[#134238] px-3 py-3" aria-label={tc.digitando}>
              {[0, 1, 2].map((n) => (
                <span key={n} className="size-1.5 animate-bounce rounded-full bg-[#c4d3c5] motion-reduce:animate-none" style={{ animationDelay: `${n * 150}ms` }} />
              ))}
            </span>
          </div>
        ) : null}
      </div>

      {erro ? (
        <p role="alert" className="mx-3 mb-1 rounded-xl bg-[#f3a493]/10 px-3 py-2 text-sm text-[#f3a493]">
          {erro}
        </p>
      ) : null}

      {/* As perguntas prontas, como nos aplicativos do ramo: um toque e a conversa começa. */}
      {podeEscrever && !gravando && !escreveu && texto === "" && sugestoes.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none]" data-testid="area-chat-sugestoes">
          {sugestoes.map((s) => (
            <button
              key={s}
              type="button"
              disabled={enviando}
              onClick={() => void mandarTexto(s)}
              className="shrink-0 rounded-full border border-[#e7d9b8]/35 bg-[#134238] px-3.5 py-2 text-[13.5px] text-[#efe3c4] active:scale-95 disabled:opacity-40"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      {/* O campo: texto, foto e áudio. */}
      {!podeEscrever ? (
        <p className="border-t border-white/10 px-4 pt-3 text-center text-sm text-[#a9bfb0]" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}>{tc.semConversa}</p>
      ) : gravando ? (
        <div className="flex items-center gap-2 border-t border-white/10 bg-[#103a30] p-2" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.5rem)" }}>
          <button
            type="button"
            onClick={() => pararGravacao(true)}
            aria-label={tc.cancelar}
            title={tc.cancelar}
            className="flex size-11 items-center justify-center rounded-full text-[#f3a493] hover:bg-white/5"
          >
            <Trash2 className="size-5" aria-hidden />
          </button>
          <p className="flex flex-1 items-center gap-2 text-[15px] text-[#f6f0e4]" role="status">
            <span className="size-2.5 animate-pulse rounded-full bg-[#f3533f]" aria-hidden />
            {tc.gravando} {mm}:{ss}
          </p>
          <button
            type="button"
            onClick={() => pararGravacao(false)}
            aria-label={tc.pararEEnviar}
            title={tc.pararEEnviar}
            className="flex size-11 items-center justify-center rounded-full bg-[#e7d9b8] text-[#0f231e] active:scale-95"
            data-testid="area-chat-parar-audio"
          >
            <Square className="size-4" weight="fill" aria-hidden />
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void mandarTexto();
          }}
          className="flex items-end gap-1.5 border-t border-white/10 bg-[#103a30] p-2"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.5rem)" }}
        >
          <input
            ref={foto}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void mandarArquivo(f, f.name);
            }}
          />
          {semSessao ? null : (
            <button
              type="button"
              onClick={() => foto.current?.click()}
              disabled={enviando}
              aria-label={tc.mandarFoto}
              title={tc.mandarFoto}
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#c4d3c5] hover:bg-white/5 disabled:opacity-40"
            >
              <Camera className="size-5" aria-hidden />
            </button>
          )}
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && texto.trim() !== "" && !enviando) {
                e.preventDefault();
                void mandarTexto();
              }
            }}
            maxLength={4000}
            rows={1}
            className="max-h-36 min-h-[2.75rem] flex-1 resize-none rounded-3xl bg-white/[0.07] px-4 py-2.5 text-base text-[#f6f0e4] outline-hidden placeholder:text-[#7f9a8b] [field-sizing:content]"
            placeholder={tc.escrevaAqui}
            aria-label={tc.escrevaAqui}
            data-testid="area-chat-texto"
          />
          {texto.trim() !== "" || semSessao ? (
            <button
              type="submit"
              disabled={enviando || texto.trim() === ""}
              aria-label={tc.enviar}
              title={tc.enviar}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#e7d9b8] text-[#0f231e] active:scale-95 disabled:opacity-40"
              data-testid="area-chat-enviar"
            >
              <ArrowUp className="size-5" strokeWidth={2.5} aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void comecarGravacao()}
              disabled={enviando}
              aria-label={tc.gravarAudio}
              title={tc.gravarAudio}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#e7d9b8] text-[#0f231e] active:scale-95 disabled:opacity-40"
              data-testid="area-chat-gravar"
            >
              <Mic className="size-5" aria-hidden />
            </button>
          )}
        </form>
      )}
      </div>
    </section>
  );
}
