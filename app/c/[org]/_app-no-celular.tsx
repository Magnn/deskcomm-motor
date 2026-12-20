"use client";
/**
 * O APP NO CELULAR (20/12/2026): o funil de instalação e o número no ícone. Em 30 dias, 105 pessoas abriram a área
 * pelo navegador e 2 pelo ícone — e no iPhone, sem instalar, não existe aviso. Cada aparelho tem o seu caminho
 * (`lib/area-do-cliente/aparelho.ts`), e cada passo do funil vai para o painel (0994): mostrou como instalar → tocou →
 * o navegador confirmou. Abrir pelo ícone já era contado (`visitou` com ref `app`).
 *
 *  - `AppNoCelular`: sempre montado. Abrir a área zera o número no ícone e tira da bandeja os avisos já vistos; registra
 *    a instalação quando o navegador a confirma (`appinstalled`, Android e computador).
 *  - `InstalarApp`: o cartão da aba Você. Só conta "mostrou" quando aparece na tela de verdade (as abas ficam montadas,
 *    escondidas).
 *  - `ComoInstalar`: os passos de cada aparelho, também usados pelo convite do aviso no iPhone.
 */
import * as React from "react";

import { Check, Copy, Download, Share, Sparkles, Square } from "@/components/area/icones";

import { aparelhoDoNavegador, type Aparelho } from "@/lib/area-do-cliente/aparelho";
import { copyToClipboard } from "@/lib/clipboard";

import { CARTAO, SERIF, SOBRETITULO } from "./_tema";

export interface TextosDoInstalar {
  titulo: string;
  texto: string;
  instalar: string;
  comoInstalar: string;
  pronto: string;
  passoCompartilhar: string;
  passoAdicionar: string;
  passoAbrir: string;
  android: string;
  outroApp: string;
  copiar: string;
  copiado: string;
}

type TipoDoFunil = "app_oferecido" | "app_instalar_tocado" | "app_instalado";

interface PedidoDeInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function estaInstalado(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Conta um passo do funil (uma vez por montagem; o servidor ainda deduplica por sessão). Falha de rede não importa. */
export function useFunilDoApp(slug: string) {
  const contados = React.useRef(new Set<TipoDoFunil>());
  return React.useCallback(
    (tipo: TipoDoFunil) => {
      if (contados.current.has(tipo)) return;
      contados.current.add(tipo);
      void fetch(`/api/v1/area/publica/${slug}/eventos`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, aparelho: aparelhoDoNavegador(navigator.userAgent) }),
        keepalive: true,
      }).catch(() => undefined);
    },
    [slug],
  );
}

export function AppNoCelular({ slug }: { slug: string }) {
  const contar = useFunilDoApp(slug);
  React.useEffect(() => {
    const escopo = `/c/${slug}/`;
    const zerar = () => {
      if (document.visibilityState !== "visible") return;
      const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
      void nav.clearAppBadge?.().catch(() => undefined);
      void navigator.serviceWorker
        ?.getRegistration(escopo)
        .then((r) => r?.getNotifications())
        .then((avisos) => avisos?.forEach((a) => a.close()))
        .catch(() => undefined);
    };
    zerar();
    // O worker novo (com o número no ícone) chega a quem já ligou o aviso sem esperar as 24 h do navegador.
    void navigator.serviceWorker?.getRegistration(escopo).then((r) => r?.update()).catch(() => undefined);
    const instalou = () => contar("app_instalado");
    document.addEventListener("visibilitychange", zerar);
    window.addEventListener("appinstalled", instalou);
    return () => {
      document.removeEventListener("visibilitychange", zerar);
      window.removeEventListener("appinstalled", instalou);
    };
  }, [slug, contar]);
  return null;
}

/** Os passos de cada aparelho. No iPhone, os três toques; no Android sem a oferta do navegador, o menu. */
export function ComoInstalar({ aparelho, ti }: { aparelho: Aparelho; ti: TextosDoInstalar }) {
  const [copiado, setCopiado] = React.useState(false);
  if (aparelho === "iphone") {
    const passos = [
      { icone: Share, texto: ti.passoCompartilhar },
      { icone: Square, texto: ti.passoAdicionar },
      { icone: Sparkles, texto: ti.passoAbrir },
    ];
    return (
      <ol className="mt-3 space-y-2 text-left" data-testid="app-como-instalar">
        {passos.map(({ icone: Icone, texto }, i) => (
          <li key={texto} className="flex items-center gap-3 rounded-xl bg-white/5 p-3 text-[15px] text-[#e7def3]">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#c9a54e]/15 text-[13px] font-semibold text-[#e2c47a]" aria-hidden>
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">{texto}</span>
            <Icone className="size-5 shrink-0 text-[#e2c47a]" aria-hidden />
          </li>
        ))}
      </ol>
    );
  }
  if (aparelho === "outro_app") {
    return (
      <div className="mt-3 rounded-xl bg-white/5 p-3 text-left text-[15px] text-[#e7def3]" data-testid="app-como-instalar">
        <p>{ti.outroApp}</p>
        <button
          type="button"
          onClick={() => void copyToClipboard(window.location.href).then((ok) => setCopiado(ok))}
          className="mt-3 inline-flex h-11 items-center gap-2 rounded-full border border-[#c9a54e]/60 px-5 text-sm font-semibold text-[#f0dca8]"
        >
          {copiado ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copiado ? ti.copiado : ti.copiar}
        </button>
      </div>
    );
  }
  return (
    <p className="mt-3 rounded-xl bg-white/5 p-3 text-left text-[15px] text-[#e7def3]" data-testid="app-como-instalar">
      {ti.android}
    </p>
  );
}

export function InstalarApp({ slug, ti }: { slug: string; ti: TextosDoInstalar }) {
  const contar = useFunilDoApp(slug);
  const ref = React.useRef<HTMLElement>(null);
  const [aparelho, setAparelho] = React.useState<Aparelho | "instalado" | null>(null);
  const [pedido, setPedido] = React.useState<PedidoDeInstalacao | null>(null);
  const [abriu, setAbriu] = React.useState(false);
  const [pronto, setPronto] = React.useState(false);

  React.useEffect(() => {
    // O aparelho só existe no navegador: decidido depois da montagem, para o servidor e o cliente renderizarem igual.
    const guardar = (e: Event) => {
      e.preventDefault();
      setPedido(e as PedidoDeInstalacao);
    };
    window.addEventListener("beforeinstallprompt", guardar);
    const instalou = () => setPronto(true);
    window.addEventListener("appinstalled", instalou);
    const t = window.setTimeout(() => setAparelho(estaInstalado() ? "instalado" : aparelhoDoNavegador(navigator.userAgent)), 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", guardar);
      window.removeEventListener("appinstalled", instalou);
    };
  }, []);

  // No computador sem a oferta do navegador não há o que ensinar: o cartão não aparece.
  const visivel = aparelho !== null && aparelho !== "instalado" && !(aparelho === "computador" && !pedido);

  React.useEffect(() => {
    const el = ref.current;
    if (!visivel || !el) return;
    const olho = new IntersectionObserver((vistos) => {
      if (vistos.some((v) => v.isIntersecting)) {
        contar("app_oferecido");
        olho.disconnect();
      }
    });
    olho.observe(el);
    return () => olho.disconnect();
  }, [visivel, contar]);

  if (!visivel) return null;

  const instalarAgora = async () => {
    contar("app_instalar_tocado");
    if (!pedido) return;
    await pedido.prompt().catch(() => undefined);
    const escolha = await pedido.userChoice?.catch(() => null);
    if (escolha?.outcome === "accepted") setPronto(true);
    setPedido(null);
  };

  return (
    <section ref={ref} className={CARTAO} data-testid="app-instalar">
      <p className={SOBRETITULO}>{ti.titulo}</p>
      <h2 className={`${SERIF} mt-2 text-[22px] leading-snug`}>{pronto ? ti.pronto : ti.texto}</h2>
      {pronto ? null : pedido ? (
        <button
          type="button"
          onClick={() => void instalarAgora()}
          className="mt-4 inline-flex h-12 items-center gap-2 rounded-full bg-[#c9a54e] px-6 text-[16px] font-semibold text-[#1b1433]"
          data-testid="app-instalar-botao"
        >
          <Download className="size-5" aria-hidden />
          {ti.instalar}
        </button>
      ) : abriu ? (
        <ComoInstalar aparelho={aparelho} ti={ti} />
      ) : (
        <button
          type="button"
          onClick={() => {
            contar("app_instalar_tocado");
            setAbriu(true);
          }}
          className="mt-4 inline-flex h-12 items-center gap-2 rounded-full bg-[#c9a54e] px-6 text-[16px] font-semibold text-[#1b1433]"
          data-testid="app-instalar-como"
        >
          <Download className="size-5" aria-hidden />
          {ti.comoInstalar}
        </button>
      )}
    </section>
  );
}
