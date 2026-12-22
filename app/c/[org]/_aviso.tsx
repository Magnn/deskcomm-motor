"use client";
/**
 * O APP E O AVISO DIÁRIO na área do cliente: instalar a área no celular (ícone na tela de início) e ligar
 * UM aviso por dia — "a sua carta de hoje abriu" — na hora da empresa.
 *
 * Cada aparelho tem o seu caminho:
 *  - Android/computador: o navegador oferece instalar (`beforeinstallprompt`) e o aviso liga aqui mesmo;
 *  - iPhone: o aviso só existe com a área instalada (iOS 16.4+). Fora do app, a tela ensina a instalar
 *    pelo Compartilhar › Adicionar à Tela de Início; aberta pelo ícone, liga o aviso normalmente.
 *
 * Convida, nunca cobra: "Agora não" esconde o cartão neste aparelho (o pedido da conversa volta outro dia, até três
 * recusas), e desligar é um toque.
 *
 * E convida DEPOIS do valor: na primeira visita o cartão não aparece; aparece a partir do segundo dia
 * (`convidarJa`, decidido no servidor) ou logo depois de a pessoa revelar a carta ou terminar uma leitura
 * (`EVENTO_DE_VALOR`). No iPhone, a instrução de instalar só aparece quando ela toca em "Quero receber".
 */
import * as React from "react";

import { Bell, BellOff, Download, Share, X } from "@/components/area/icones";

import { aparelhoDoNavegador } from "@/lib/area-do-cliente/aparelho";
import { EVENTO_DE_VALOR, EVENTO_PEDIR_AVISO, adiarPedido, lerAdiamento, pedidoAdiado } from "@/lib/area-do-cliente/avisos";

import { ComoInstalar, useFunilDoApp, type TextosDoInstalar } from "./_app-no-celular";
import { SERIF } from "./_tema";


export interface TextosDoAviso {
  titulo: string;
  gostou: string;
  convite: string;
  queroReceber: string;
  contencao: string;
  ativar: string;
  ativando: string;
  instalar: string;
  agoraNao: string;
  ligado: string;
  /** "Ative e ganhe {n} créditos…" (recompensa por ativar, `recompensas.ts`). */
  premio: string;
  ganhou: string;
  desligar: string;
  bloqueado: string;
  iphone: string;
  falhou: string;
  /** No destaque: "A sua próxima carta abre amanhã às {hora}". */
  amanha: string;
  /** No destaque: o botão único, "Me avise amanhã". */
  meAvise: string;
}

type Estado = "carregando" | "disponivel" | "ligado" | "iphone_instalar" | "bloqueado" | "sem_suporte";

function chaveEmBytes(base64: string): Uint8Array {
  const preenchida = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bruto = atob(preenchida);
  return Uint8Array.from(bruto, (c) => c.charCodeAt(0));
}

/** Resolve quando o worker deste registro está ativo — independente de ele controlar a página aberta. */
export function workerAtivo(registro: ServiceWorkerRegistration): Promise<void> {
  const sw = registro.installing ?? registro.waiting ?? registro.active;
  if (!sw || sw.state === "activated") return Promise.resolve();
  return new Promise((resolve, reject) => {
    sw.addEventListener("statechange", () => {
      if (sw.state === "activated") resolve();
      else if (sw.state === "redundant") reject(new Error("worker_redundante"));
    });
  });
}

interface PedidoDeInstalacao extends Event {
  prompt: () => Promise<void>;
}

const OCULTO = (slug: string) => `area-aviso-oculto:${slug}`;
/** O dia de hoje no relógio do aparelho (AAAA-MM-DD): é o "outro dia" do "Agora não" da conversa. */
const hojeNoAparelho = () => new Date().toLocaleDateString("en-CA");

/**
 * `destaque` (teste do aviso primeiro, `naProvaDoAvisoPrimeiro`): o convite vem logo abaixo da carta como o próximo
 * passo — cartão inteiro, a promessa de amanhã como título e um botão só. Muda a forma, nunca o momento nem a lógica.
 */
/**
 * `noChat`: o pedido dentro da Conversa, um balão da guia logo abaixo da mensagem dela ("Quer que eu te avise quando
 * responder?"). Mesma lógica e o mesmo aparelho; some quando o aviso já está ligado, e o "Agora não" dele só vale para
 * o chat e adia para outro dia (`adiarPedido`). `aoMudar`: o balão apareceu ou mudou de altura (o chat desce junto).
 */
export function AvisoDiario({
  slug,
  ta,
  hora,
  convidarJa,
  premio = 0,
  destaque = false,
  ti,
  noChat = false,
  aoMudar,
}: {
  slug: string;
  ta: TextosDoAviso;
  hora: number;
  convidarJa: boolean;
  premio?: number;
  destaque?: boolean;
  ti?: TextosDoInstalar;
  noChat?: boolean;
  aoMudar?: () => void;
}) {
  const contar = useFunilDoApp(slug);
  const [ganhou, setGanhou] = React.useState(0);
  const [estado, setEstado] = React.useState<Estado>("carregando");
  const [convidar, setConvidar] = React.useState(convidarJa);
  const [acabouDeVer, setAcabouDeVer] = React.useState(false);
  const [mostrarComoInstalar, setMostrarComoInstalar] = React.useState(false);
  const [oculto, setOculto] = React.useState(false);
  const [ocupado, setOcupado] = React.useState(false);
  const [erro, setErro] = React.useState(false);
  const [instalacao, setInstalacao] = React.useState<PedidoDeInstalacao | null>(null);
  const escopo = `/c/${slug}/`;
  const chaveOculto = noChat ? `${OCULTO(slug)}:chat` : OCULTO(slug);
  const api = `/api/v1/area/publica/${slug}/avisos`;

  React.useEffect(() => {
    try {
      const guardado = window.localStorage.getItem(chaveOculto);
      setOculto(noChat ? pedidoAdiado(lerAdiamento(guardado), hojeNoAparelho()) : guardado === "1");
    } catch {
      // sem armazenamento: o cartão aparece
    }
    const guardar = (e: Event) => {
      e.preventDefault();
      setInstalacao(e as PedidoDeInstalacao);
    };
    window.addEventListener("beforeinstallprompt", guardar);
    const viuValor = () => {
      setConvidar(true);
      setAcabouDeVer(true);
    };
    window.addEventListener(EVENTO_DE_VALOR, viuValor);
    const pediu = () => {
      setOculto(false);
      setConvidar(true);
    };
    window.addEventListener(EVENTO_PEDIR_AVISO, pediu);
    void (async () => {
      const suporta = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      const ehIphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const instalado =
        window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!suporta) return setEstado(ehIphone && !instalado ? "iphone_instalar" : "sem_suporte");
      if (Notification.permission === "denied") return setEstado("bloqueado");
      const registro = await navigator.serviceWorker.getRegistration(escopo).catch(() => undefined);
      const inscricao = await registro?.pushManager.getSubscription().catch(() => null);
      setEstado(inscricao ? "ligado" : "disponivel");
    })();
    return () => {
      window.removeEventListener("beforeinstallprompt", guardar);
      window.removeEventListener(EVENTO_DE_VALOR, viuValor);
      window.removeEventListener(EVENTO_PEDIR_AVISO, pediu);
    };
  }, [chaveOculto, escopo, noChat]);

  const ativar = async () => {
    setOcupado(true);
    setErro(false);
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") {
        setEstado(permissao === "denied" ? "bloqueado" : "disponivel");
        return;
      }
      const registro = await navigator.serviceWorker.register("/area-sw.js", { scope: escopo });
      // NÃO `navigator.serviceWorker.ready`: ele só resolve quando um worker controla ESTA página, e a área
      // abre em `/c/<slug>` (sem a barra do escopo) ou pelo apelido — a espera nunca terminava ("Ativando…"
      // para sempre, zero inscritas). Espera-se a ativação do próprio registro.
      await workerAtivo(registro);
      const r = await fetch(api, { credentials: "same-origin" });
      const j = (await r.json()) as { data?: { chave: string } };
      if (!j.data?.chave) throw new Error("sem chave");
      const inscricao = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: chaveEmBytes(j.data.chave) as BufferSource,
      });
      const salvo = await fetch(api, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(inscricao.toJSON()),
      });
      if (!salvo.ok) throw new Error(`http_${salvo.status}`);
      const resposta = (await salvo.json().catch(() => null)) as { data?: { premio?: number } } | null;
      setGanhou(resposta?.data?.premio ?? 0);
      setEstado("ligado");
    } catch {
      setErro(true);
    } finally {
      setOcupado(false);
    }
  };

  const desligar = async () => {
    setOcupado(true);
    try {
      const registro = await navigator.serviceWorker.getRegistration(escopo);
      const inscricao = await registro?.pushManager.getSubscription();
      if (inscricao) {
        await fetch(api, {
          method: "DELETE",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: inscricao.endpoint }),
        });
        await inscricao.unsubscribe();
      }
      setEstado("disponivel");
    } finally {
      setOcupado(false);
    }
  };

  const esconder = () => {
    setOculto(true);
    try {
      const guardar = noChat ? JSON.stringify(adiarPedido(lerAdiamento(window.localStorage.getItem(chaveOculto)), hojeNoAparelho())) : "1";
      window.localStorage.setItem(chaveOculto, guardar);
    } catch {
      // sem armazenamento: some só nesta visita
    }
  };
  React.useEffect(() => {
    aoMudar?.();
  }, [aoMudar, estado, oculto, convidar, mostrarComoInstalar, erro, ocupado]);

  // O funil do app (0994): este convite também é a porta de instalar — no iPhone, a única para o aviso.
  const ofereceInstalar =
    (estado === "iphone_instalar" && convidar && !oculto) || (instalacao !== null && (estado === "ligado" || (estado === "disponivel" && convidar && !oculto)));
  React.useEffect(() => {
    if (ofereceInstalar) contar("app_oferecido");
  }, [ofereceInstalar, contar]);
  const instalarAgora = () => {
    contar("app_instalar_tocado");
    void instalacao?.prompt().then(() => setInstalacao(null));
  };

  if (estado === "carregando" || estado === "sem_suporte") return null;
  // No chat, "liberar nas configurações do navegador" seria um cartão fixo sobre o campo que ela não resolve dali.
  if (noChat && estado === "bloqueado") return null;
  if (estado === "ligado") {
    if (noChat) return null;
    return (
      <p className="flex items-center justify-center gap-2 text-xs text-[#9db5a6]" data-testid="aviso-ligado">
        <Bell className="size-3.5" aria-hidden />
        {ganhou > 0 ? `${ta.ganhou.replace("{n}", String(ganhou))} · ` : ""}
        {ta.ligado.replace("{hora}", `${hora}h`)} ·{" "}
        <button type="button" onClick={() => void desligar()} disabled={ocupado} className="underline underline-offset-4">
          {ta.desligar}
        </button>
        {instalacao ? (
          <>
            {" · "}
            <button type="button" onClick={instalarAgora} className="underline underline-offset-4" data-testid="aviso-instalar">
              {ta.instalar}
            </button>
          </>
        ) : null}
      </p>
    );
  }
  if (oculto || !convidar) return null;

  const botao = destaque
    ? "flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#e7d9b8] px-5 text-[16px] font-semibold text-[#0f231e]"
    : "inline-flex h-11 items-center gap-2 rounded-full bg-[#e7d9b8] px-5 text-sm font-semibold text-[#0f231e]";
  const acoes = (
    <>
      {estado === "iphone_instalar" ? (
        mostrarComoInstalar ? (
          ti ? (
            <ComoInstalar aparelho={aparelhoDoNavegador(navigator.userAgent)} ti={ti} />
          ) : (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-white/5 p-3 text-left text-sm text-[#efe5d3]">
              <Share className="mt-0.5 size-4 shrink-0 text-[#e7d9b8]" aria-hidden />
              {ta.iphone}
            </p>
          )
        ) : (
          <button
            type="button"
            onClick={() => {
              contar("app_instalar_tocado");
              setMostrarComoInstalar(true);
            }}
            className={`mt-3 ${botao}`}
          >
            <Bell className="size-4" aria-hidden />
            {destaque ? ta.meAvise : ta.queroReceber}
          </button>
        )
      ) : estado === "bloqueado" ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-white/5 p-3 text-left text-sm text-[#efe5d3]">
          <BellOff className="mt-0.5 size-4 shrink-0 text-[#e7d9b8]" aria-hidden />
          {ta.bloqueado}
        </p>
      ) : (
        <div className={destaque ? "mt-4 space-y-2" : "mt-3 flex flex-wrap gap-2"}>
          <button
            type="button"
            onClick={() => void ativar()}
            disabled={ocupado}
            className={`${botao} transition active:scale-[0.98] disabled:opacity-60`}
            data-testid="aviso-ativar"
          >
            <Bell className="size-4" aria-hidden />
            {ocupado ? ta.ativando : destaque ? ta.meAvise : ta.ativar}
          </button>
          {instalacao ? (
            <button
              type="button"
              onClick={instalarAgora}
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#e7d9b8]/60 px-5 text-sm font-semibold text-[#efe3c4] ${destaque ? "w-full" : ""}`}
            >
              <Download className="size-4" aria-hidden />
              {ta.instalar}
            </button>
          ) : null}
        </div>
      )}
      {erro ? (
        <p role="alert" className="mt-2 text-sm text-[#f3b2a4]">
          {ta.falhou}
        </p>
      ) : null}
    </>
  );

  if (noChat) {
    // O PEDIDO NA CONVERSA (22/12/2026): a guia pergunta logo abaixo da mensagem dela — é a hora em que ela quer saber da
    // resposta. Um balão do lado da guia, para não pesar como um cartão sobre o campo de escrever.
    return (
      <div className="flex justify-start" data-testid="area-chat-aviso">
        <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-[#e7d9b8]/30 bg-[#134238] px-3 pb-1 pt-2.5 text-[#f6f0e4] shadow-sm">
          <p className="flex items-start gap-2 text-[15px] leading-snug">
            <Bell className="mt-0.5 size-4 shrink-0 text-[#e7d9b8]" aria-hidden />
            {ta.titulo}
          </p>
          {ta.convite ? <p className="mt-1 text-[13px] leading-relaxed text-[#c4d3c5]">{ta.convite}</p> : null}
          {acoes}
          <button type="button" onClick={esconder} className="min-h-11 pr-2 text-sm text-[#9db5a6] underline underline-offset-4" data-testid="aviso-agora-nao">
            {ta.agoraNao}
          </button>
        </div>
      </div>
    );
  }

  if (destaque) {
    // O PRÓXIMO PASSO, logo abaixo da carta: a promessa de amanhã, o porquê numa frase e um botão só.
    return (
      <section className="rounded-3xl border border-[#e7d9b8]/40 bg-[#e7d9b8]/[0.09] p-6 text-center" data-testid="aviso-convite" data-destaque="sim">
        <span aria-hidden className="mx-auto grid size-12 place-items-center rounded-full bg-[#e7d9b8]/20 text-[#e7d9b8]">
          <Bell className="size-6" />
        </span>
        <p className={`${SERIF} mt-4 text-[22px] leading-snug text-[#efe3c4]`}>
          {acabouDeVer ? `${ta.gostou} ` : ""}
          {ta.amanha}
        </p>
        <p className="mt-2 text-[15px] leading-relaxed text-[#c4d3c5]">
          {ta.convite.replace("{hora}", `${hora}h`)} {ta.contencao}
        </p>
        {premio > 0 ? (
          <p className="mt-3 text-[15px] font-semibold text-[#e7d9b8]" data-testid="aviso-premio">
            {ta.premio.replace("{n}", String(premio))}
          </p>
        ) : null}
        {acoes}
        <button type="button" onClick={esconder} className="mt-3 min-h-11 px-4 text-sm text-[#9db5a6] underline underline-offset-4">
          {ta.agoraNao}
        </button>
      </section>
    );
  }

  // O convite é uma FAIXA, não mais um cartão do tamanho dos outros: o prêmio em destaque, o sino à esquerda e o
  // "agora não" num X. Ele segue no Hoje (é o único jeito de ela voltar sozinha), só sem pesar como a carta.
  return (
    <section className="relative rounded-3xl border border-[#e7d9b8]/25 bg-[#e7d9b8]/[0.06] p-4 pr-12" data-testid="aviso-convite">
      <button
        type="button"
        onClick={esconder}
        aria-label={ta.agoraNao}
        className="absolute right-1.5 top-1.5 flex size-11 items-center justify-center rounded-full text-[#9db5a6] hover:bg-white/[0.06]"
      >
        <X className="size-4" aria-hidden />
      </button>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e7d9b8]/15 text-[#e7d9b8]">
          <Bell className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-snug text-[#efe3c4]" data-testid={premio > 0 ? "aviso-premio" : undefined}>
            {premio > 0 ? ta.premio.replace("{n}", String(premio)) : ta.titulo}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-[#c4d3c5]">
            {acabouDeVer ? `${ta.gostou} ` : ""}
            {ta.convite.replace("{hora}", `${hora}h`)} {ta.contencao}
          </p>
          {acoes}
        </div>
      </div>
    </section>
  );
}
