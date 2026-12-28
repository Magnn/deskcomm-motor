"use client";
/**
 * As abas da área do cliente, com a barra fixa no rodapé do celular
 * (o desenho dos apps que lideram o mercado: o que é dela primeiro, a oferta
 * por último).
 *
 * Todas as abas já chegam desenhadas do servidor; aqui só se escolhe qual
 * aparece. As escondidas continuam montadas: o "Fale com a gente" segue
 * buscando respostas mesmo com a pessoa em outra aba. A aba aberta vai para o
 * endereço (`?aba=conversa`), então um link pode abrir direto nela e o
 * "voltar" do celular não tira a pessoa da área.
 */
import * as React from "react";
import { IconeConversa, IconeGuias, IconeHoje, IconeLeituras, IconeVoce } from "@/components/area/icones";

import { ABAS_DA_AREA, abaValida, type AbaDaArea } from "@/lib/area-do-cliente/abas";
import { EVENTO_NAO_LIDAS } from "@/lib/area-do-cliente/nao-lidas";

export type { AbaDaArea };


const ICONE = { hoje: IconeHoje, trabalho: IconeVoce, conversa: IconeConversa, explorar: IconeLeituras, catalogo: IconeGuias } as const;

/** Um link ou botão de dentro de uma aba que leva para outra (ex.: "Responder" na aba Hoje). */
export const IrParaAba = React.createContext<(aba: AbaDaArea) => void>(() => {});

/** A troca de aba vira um evento da janela (`area:aba`): quem mede (`_analise.tsx`) escuta, sem as abas saberem dele. */
export const EVENTO_DE_ABA = "area:aba";
function avisarTrocaDeAba(aba: AbaDaArea): void {
  window.dispatchEvent(new CustomEvent<AbaDaArea>(EVENTO_DE_ABA, { detail: aba }));
}

export function BotaoIrParaAba({ aba, className, style, children }: { aba: AbaDaArea; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const ir = React.useContext(IrParaAba);
  return (
    <a
      href={`?aba=${aba}`}
      className={className}
      style={style}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        ir(aba);
      }}
    >
      {children}
    </a>
  );
}

/**
 * Fecha a gaveta aberta (o `<dialog>` modal de `_vitrine.tsx`) antes de trocar de aba. Sem isto, um botão de aba
 * DENTRO da gaveta escondia o painel com o diálogo ainda modal: a tela ficava inerte e a rolagem presa.
 */
function fecharGavetas(): void {
  // Sem `close()` (Safari < 15.4, jsdom), tirar o atributo fecha do mesmo jeito.
  document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((d) => (typeof d.close === "function" ? d.close() : d.removeAttribute("open")));
}

export function AbasDaArea({
  inicial,
  rotulos,
  rotuloDaBarra,
  cor,
  paineis,
  rodape,
  acao,
}: {
  inicial: AbaDaArea;
  rotulos: Record<AbaDaArea, string>;
  rotuloDaBarra: string;
  cor: string;
  paineis: Record<AbaDaArea, React.ReactNode>;
  rodape: React.ReactNode;
  /** Um botão que flutua sobre a barra, só no Hoje (o "Pergunte às cartas"). */
  acao?: React.ReactNode;
}) {
  const [aba, setAba] = React.useState<AbaDaArea>(inicial);
  // De onde veio a troca: o painel novo entra deslizando do lado certo (para a direita quem avança na barra).
  const [lado, setLado] = React.useState<1 | -1 | 0>(0);
  // As respostas que ela ainda não viu no chat, como o número verde do WhatsApp. Quem conta é o chat, a cada busca.
  const [naoLidas, setNaoLidas] = React.useState(0);
  React.useEffect(() => {
    const aoContar = (e: Event) => setNaoLidas(Math.max(0, Number((e as CustomEvent<number>).detail) || 0));
    window.addEventListener(EVENTO_NAO_LIDAS, aoContar);
    return () => window.removeEventListener(EVENTO_NAO_LIDAS, aoContar);
  }, []);

  // Descendo a página a barra encolhe (só ícones) e volta ao subir: o conteúdo ganha a tela enquanto ela lê.
  const [compacta, setCompacta] = React.useState(false);
  React.useEffect(() => {
    let ultimo = window.scrollY;
    let pedido = 0;
    const aoRolar = () => {
      if (pedido) return;
      pedido = window.requestAnimationFrame(() => {
        pedido = 0;
        const y = window.scrollY;
        if (Math.abs(y - ultimo) < 8) return;
        setCompacta(y > 120 && y > ultimo);
        ultimo = y;
      });
    };
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => {
      window.removeEventListener("scroll", aoRolar);
      if (pedido) window.cancelAnimationFrame(pedido);
    };
  }, []);

  // O "voltar" do celular troca de aba, como em qualquer aplicativo.
  React.useEffect(() => {
    const aoVoltar = () => {
      fecharGavetas();
      const voltou = abaValida(new URLSearchParams(window.location.search).get("aba"));
      setAba(voltou);
      avisarTrocaDeAba(voltou);
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, []);

  const atual = React.useRef(aba);
  React.useEffect(() => {
    atual.current = aba;
  }, [aba]);
  const ir = React.useCallback((nova: AbaDaArea) => {
    fecharGavetas();
    if (atual.current !== nova) {
      const url = new URL(window.location.href);
      if (nova === "hoje") url.searchParams.delete("aba");
      else url.searchParams.set("aba", nova);
      url.hash = "";
      window.history.pushState(null, "", url);
      setLado(ABAS_DA_AREA.indexOf(nova) > ABAS_DA_AREA.indexOf(atual.current) ? 1 : -1);
      setAba(nova);
      avisarTrocaDeAba(nova);
    }
    setCompacta(false);
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <IrParaAba.Provider value={ir}>
      <style>{`@keyframes aba-entra{from{opacity:0;transform:translateX(var(--aba-de))}to{opacity:1;transform:none}}.aba-entra{animation:aba-entra .32s cubic-bezier(.2,.8,.2,1)}@media (prefers-reduced-motion:reduce){.aba-entra{animation:none}}`}</style>
      {ABAS_DA_AREA.map((a) => (
        <div
          key={`${a}`}
          role="tabpanel"
          id={`aba-${a}`}
          aria-labelledby={`botao-aba-${a}`}
          hidden={a !== aba}
          data-testid={`area-aba-${a}`}
          className={a === aba && lado !== 0 ? "aba-entra" : undefined}
          style={a === aba && lado !== 0 ? ({ "--aba-de": `${lado * 18}px` } as React.CSSProperties) : undefined}
        >
          {paineis[a]}
        </div>
      ))}
      {/* Razão social, sair e idioma são da conta: no fim de toda aba viravam rodapé de cartório. */}
      {aba === "trabalho" ? rodape : null}

      {/* A ação do Hoje ("Pergunte às cartas"): perto do polegar, some junto com a barra quando ela desce lendo. */}
      {acao && aba === "hoje" ? (
        <div className={`pointer-events-none fixed inset-x-0 z-40 flex justify-center px-5 transition duration-300 motion-reduce:transition-none ${compacta ? "translate-y-6 opacity-0" : ""}`} style={{ bottom: "calc(env(safe-area-inset-bottom) + 92px)" }} aria-hidden={compacta || undefined}>
          <div className={`w-full max-w-md ${compacta ? "" : "pointer-events-auto"}`} inert={compacta || undefined}>{acao}</div>
        </div>
      ) : null}
      {/*
        A barra em PÍLULA, flutuando sobre o conteúdo (o desenho dos apps de 2026, não a faixa colada no rodapé): cada aba
        com o ícone e o nome embaixo, a aberta preenchida; descendo a página, a barra encolhe para só os ícones e volta ao
        subir. Na Conversa ela sai: o chat ocupa a tela, como no WhatsApp, e a seta do topo do chat é a volta.
      */}
      {aba === "conversa" ? null : (
      <nav
        aria-label={rotuloDaBarra}
        className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 14px)" }}
      >
        <div
          role="tablist"
          aria-label={rotuloDaBarra}
          className={`pointer-events-auto flex items-center gap-0.5 rounded-full border border-[#d9cba8]/20 bg-[#0f231e]/85 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.95)] backdrop-blur-xl transition-[padding] duration-300 motion-reduce:transition-none ${compacta ? "p-1" : "p-1.5"}`}
        >
          {ABAS_DA_AREA.map((a) => {
            const Icone = ICONE[a];
            const ativa = a === aba;
            return (
              <button
                key={a}
                type="button"
                role="tab"
                id={`botao-aba-${a}`}
                aria-selected={ativa}
                aria-controls={`aba-${a}`}
                tabIndex={ativa ? 0 : -1}
                onClick={() => ir(a)}
                onKeyDown={(e) => {
                  const indice = ABAS_DA_AREA.indexOf(a);
                  const proxima = e.key === "Home" ? ABAS_DA_AREA[0] : e.key === "End" ? ABAS_DA_AREA[ABAS_DA_AREA.length - 1] : e.key === "ArrowRight" ? ABAS_DA_AREA[(indice + 1) % ABAS_DA_AREA.length] : e.key === "ArrowLeft" ? ABAS_DA_AREA[(indice + ABAS_DA_AREA.length - 1) % ABAS_DA_AREA.length] : undefined;
                  if (!proxima) return;
                  e.preventDefault();
                  ir(proxima);
                  document.getElementById(`botao-aba-${proxima}`)?.focus();
                }}
                className={`relative flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-full font-semibold leading-none transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-95 motion-reduce:transition-none ${
                  compacta ? "px-3 py-2" : "px-1.5 py-1.5 text-[11px] max-[359px]:px-1 max-[359px]:text-[10px]"
                }`}
                style={ativa ? { background: cor, color: "#0f231e", outlineColor: cor } : { color: "#9db5a6", outlineColor: cor }}
                data-testid={`area-botao-aba-${a}`}
              >
                <Icone
                  className={`size-[22px] shrink-0 transition-transform duration-500 [transition-timing-function:cubic-bezier(.3,1.6,.5,1)] motion-reduce:transition-none ${ativa ? "-rotate-6 scale-110" : ""}`}
                  strokeWidth={ativa ? 1.9 : 1.5}
                  aria-hidden
                />
                {/*
                  O nome nas cinco abas (22/12/2026): ícone sozinho não diz o que tem atrás dele. Medido a 360px com a Hanken
                  nos seis idiomas (o mais largo, o francês, ocupa 314px). Com a barra encolhida, fica para o leitor de tela.
                */}
                <span className={compacta ? "sr-only" : "whitespace-nowrap"}>{rotulos[a]}</span>
                {a === "conversa" && naoLidas > 0 ? (
                  <span
                    className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-[#e7d9b8] px-1 text-[11px] font-bold leading-5 text-[#0f231e]"
                    data-testid="area-nao-lidas"
                  >
                    {naoLidas > 99 ? "99+" : naoLidas}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
      )}
    </IrParaAba.Provider>
  );
}
