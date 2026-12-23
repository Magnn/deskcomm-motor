"use client";

/**
 * A VITRINE do Explorar: prateleiras de cartões que deslizam para o lado, e cada cartão abre uma GAVETA que sobe
 * da base da tela com o conteúdo e o pagamento.
 *
 * Por que existe (20/10/2026): o Explorar era uma coluna de onze blocos, com 5 mil pixels de altura, e quatro
 * deles mostravam "Pagar com Pix / Pagar com cartão" antes de a pessoa querer qualquer coisa — parecia uma página
 * de cobrança, não um lugar. Agora a tela mostra O QUE existe (título, uma linha, o valor) e o pagamento só aparece
 * depois do toque, dentro da gaveta. O que vai na gaveta são os MESMOS componentes de antes: a regra de cobrança
 * não mudou, só o momento em que ela aparece.
 */
import * as React from "react";
import { BookOpen, ChevronRight, Flame, Gift, HandHeart, Heart, Moon, Sparkles, Star, X, type LucideIcon } from "@/components/area/icones";

import type { AbaDaArea } from "@/lib/area-do-cliente/abas";

import { IrParaAba } from "./_abas";
import { CARTA_DO_TEMA, Ilustracao, type TemaDaIlustracao } from "./_ilustracoes";
import { SERIF } from "./_tema";

/** As fotos das cartas do baralho da empresa (`id → link`); vazio = os cartões mostram o desenho. */
export const FotosDasCartas = React.createContext<Readonly<Record<number, string>>>({});

/**
 * O provedor das fotos, como COMPONENTE: a `_vista.tsx` é de servidor, e lá o contexto de um módulo cliente chega como
 * referência — `FotosDasCartas.Provider` vira `undefined` e a área inteira cai (16/12/2026, 3 min fora do ar).
 */
export function ProvedorDasCartas({ fotos, children }: { fotos: Readonly<Record<number, string>>; children: React.ReactNode }) {
  return <FotosDasCartas.Provider value={fotos}>{children}</FotosDasCartas.Provider>;
}

/** A foto da carta para este cartão: a do nome (`carta`) ou a do tema; sem foto, `undefined` e o cartão desenha. */
function useFotoDaCarta(tema: TemaDaIlustracao | undefined, carta?: number): string | undefined {
  const fotos = React.useContext(FotosDasCartas);
  return tema ? fotos[carta ?? CARTA_DO_TEMA[tema]] : undefined;
}

/** A carta de verdade, inclinada como na mão. */
function CartaReal({ foto, classe }: { foto: string; classe: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- carta pela rota /carta da área, sem otimizador
    <img
      src={foto}
      alt=""
      loading="lazy"
      className={`pointer-events-none aspect-[500/860] rounded-md bg-[#113d33] object-cover shadow-[0_0_0_1px_rgba(231,217,184,0.5),0_14px_30px_-10px_rgba(0,0,0,0.9),0_0_26px_rgba(231,217,184,0.22)] ${classe}`}
      data-testid="area-carta-do-cartao"
    />
  );
}

export function Prateleira({ titulo, children, testId }: { titulo: string; children: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId}>
      <h2 className={`${SERIF} px-1 text-[22px] leading-tight text-[#f6f0e4]`}>{titulo}</h2>
      {/* -mx-4 + px-4: os cartões encostam na borda da tela ao deslizar, como numa vitrine de app. */}
      <div className="-mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
    </section>
  );
}

/**
 * Os ícones vão pelo NOME, não pelo componente. Quem monta a vitrine é a página (componente de servidor), e o
 * que ela passa a um componente de cliente atravessa a rede serializado: o ícone do lucide é um `forwardRef` com
 * uma função dentro, e o React recusa ("Functions cannot be passed directly to Client Components"). De 20/10 a
 * 30/10/2026 isso derrubou a área inteira de quem tinha algo na vitrine — a pessoa abria o link e via a tela de erro.
 */
const ICONES = {
  chama: Flame,
  brilho: Sparkles,
  lua: Moon,
  estrela: Star,
  presente: Gift,
  livro: BookOpen,
  coracao: Heart,
  "mao-com-coracao": HandHeart,
} as const satisfies Record<string, LucideIcon>;
export type NomeDoIcone = keyof typeof ICONES;

/** Os tons dos cartões: noite com uma luz de cor diferente, para a prateleira não ser uma fila de iguais. */
const TONS = {
  ouro: "from-[#3a2c12] via-[#134238] to-[#0d3229]",
  rosa: "from-[#4a1f3a] via-[#134238] to-[#0d3229]",
  lilas: "from-[#1f4d41] via-[#134238] to-[#0d3229]",
  azul: "from-[#1c2f5a] via-[#134238] to-[#0d3229]",
  verde: "from-[#173d33] via-[#134238] to-[#0d3229]",
} as const;
export type TomDoCartao = keyof typeof TONS;

export function CartaoDaVitrine({
  titulo,
  linha,
  preco,
  sobretitulo,
  icone,
  tema,
  carta,
  tom = "lilas",
  largo = false,
  formato = "padrao",
  prova,
  irPara,
  abreCom,
  testId,
  children,
}: {
  titulo: string;
  linha?: string | null;
  preco?: string | null;
  /** A prova social de verdade ("86 pessoas fizeram este mês"). Ausente = nada. */
  prova?: string | null;
  sobretitulo?: string | null;
  icone: NomeDoIcone;
  /** A ilustração do cartão (`_ilustracoes.tsx`). Sem ela, o ícone. */
  tema?: TemaDaIlustracao;
  /** A carta do baralho no lugar da do tema (`cartaPeloNome`), para vizinhos não repetirem. */
  carta?: number;
  tom?: TomDoCartao;
  /** Cartão de prateleira com um item só: ocupa a largura toda. */
  largo?: boolean;
  /**
   * `poster`: o cartão em pé da Loja (o desenho das prateleiras de streaming), estreito para caberem dois e meio na
   * tela do celular — a ponta do terceiro é o convite para deslizar. `padrao`: o cartão deitado de antes.
   */
  formato?: "padrao" | "poster";
  testId?: string;
  /** Só no `poster`: o toque leva direto a esta aba, sem gaveta (gaveta com um botão só é um toque a mais). */
  irPara?: AbaDaArea;
  /** Um evento da janela que também abre a gaveta (ex.: `EVENTO_PERGUNTAR`, para a Mesa abrir de outra aba). */
  abreCom?: string;
  /** O que a gaveta mostra ao tocar. */
  children?: React.ReactNode;
}) {
  const [aberta, setAberta] = React.useState(false);
  React.useEffect(() => {
    if (!abreCom) return;
    const abrir = () => setAberta(true);
    window.addEventListener(abreCom, abrir);
    return () => window.removeEventListener(abreCom, abrir);
  }, [abreCom]);
  const ir = React.useContext(IrParaAba);
  const foto = useFotoDaCarta(tema, carta);
  const Icone = ICONES[icone];
  if (formato === "poster") {
    return (
      <>
        {/* Sem `overflow-hidden`: a proporção vira altura MÍNIMA, e a prova ("112 pessoas fizeram este mês") não é cortada. */}
        <button
          type="button"
          onClick={() => (irPara ? ir(irPara) : setAberta(true))}
          data-testid={testId}
          className={`group relative flex aspect-[2/3] w-[40%] max-w-[176px] shrink-0 snap-start flex-col rounded-2xl border border-[#e7d9b8]/20 bg-gradient-to-b ${TONS[tom]} text-left shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] transition active:scale-[0.97] motion-reduce:transition-none`}
        >
          <span className="pointer-events-none flex flex-1 items-center justify-center pt-3">
            {tema ? (
              foto ? (
                <CartaReal foto={foto} classe="w-[54%] -rotate-[4deg] transition group-hover:rotate-0 motion-reduce:transition-none" />
              ) : (
                <Ilustracao tema={tema} classe="size-[92px] drop-shadow-[0_0_22px_rgba(231,217,184,0.35)] transition group-hover:scale-105 motion-reduce:transition-none" />
              )
            ) : (
              <Icone className="size-14 text-[#e7d9b8]/70" strokeWidth={1.25} aria-hidden />
            )}
          </span>
          {sobretitulo ? (
            <span className="absolute left-2 top-2 rounded-full bg-[#e7d9b8] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#0f231e]">
              {sobretitulo}
            </span>
          ) : null}
          <span className="relative block rounded-b-2xl bg-gradient-to-t from-[#072019] via-[#072019]/85 to-transparent px-3 pb-3 pt-6">
            <span className={`${SERIF} line-clamp-2 text-[16px] leading-tight text-[#f6f0e4]`}>{titulo}</span>
            {preco ? <span className="mt-1 block text-[13px] font-semibold text-[#efe3c4]">{preco}</span> : null}
            {prova ? <span className="mt-0.5 block text-[11.5px] leading-tight text-[#c4d3c5]" data-testid="area-prova-do-cartao">{prova}</span> : null}
          </span>
        </button>
        {aberta ? <Gaveta titulo={titulo} fechar={() => setAberta(false)}>{children}</Gaveta> : null}
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setAberta(true)}
        data-testid={testId}
        className={`group relative flex shrink-0 snap-start flex-col justify-between overflow-hidden rounded-3xl border border-[#e7d9b8]/20 bg-gradient-to-br ${TONS[tom]} p-5 text-left shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] transition active:scale-[0.98] motion-reduce:transition-none ${
          largo ? "min-h-[150px] w-full" : "min-h-[178px] w-[72%] max-w-[280px]"
        }`}
      >
        {tema ? (
          // A ilustração no alto do cartão: é ela que diz o que o produto é antes de ler o nome.
          <Ilustracao tema={tema} classe="pointer-events-none -ml-2 -mt-2 size-24 drop-shadow-[0_0_18px_rgba(231,217,184,0.25)]" />
        ) : (
          <>
            <Icone aria-hidden className="pointer-events-none absolute -right-4 -top-4 size-28 text-[#e7d9b8]/[0.09]" strokeWidth={1} />
            <span className="relative flex size-10 items-center justify-center rounded-2xl border border-[#e7d9b8]/30 bg-[#e7d9b8]/10 text-[#e7d9b8]">
              <Icone className="size-5" aria-hidden />
            </span>
          </>
        )}
        <span className={`relative block ${tema ? "mt-1" : "mt-5"}`}>
          {sobretitulo ? <span className="block text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#e7d9b8]">{sobretitulo}</span> : null}
          <span className={`${SERIF} mt-1 block text-[21px] leading-snug text-[#f6f0e4]`}>{titulo}</span>
          {linha ? <span className="mt-1 line-clamp-2 block text-[13.5px] leading-snug text-[#c4d3c5]">{linha}</span> : null}
          <span className="mt-3 flex items-center justify-between gap-2">
            {preco ? <span className="text-[15px] font-semibold text-[#efe3c4]">{preco}</span> : <span />}
            <ChevronRight className="size-5 text-[#e7d9b8] transition group-hover:translate-x-0.5" aria-hidden />
          </span>
        </span>
      </button>
      {aberta ? <Gaveta titulo={titulo} fechar={() => setAberta(false)}>{children}</Gaveta> : null}
    </>
  );
}

/**
 * O DESTAQUE no alto da Loja: um produto só, grande, com o comprar à mão — a capa das lojas de streaming. O
 * "Ver detalhes" abre a mesma gaveta dos cartões; o "comprar" é um link comum, como no cartão.
 */
export function DestaqueDaLoja({
  sobretitulo,
  titulo,
  linha,
  preco,
  tema,
  carta,
  comprar,
  detalhes,
  prova,
  testId,
  children,
}: {
  prova?: string | null;
  sobretitulo: string;
  titulo: string;
  linha?: string | null;
  preco: string;
  tema: TemaDaIlustracao;
  carta?: number;
  comprar: { href: string; rotulo: string };
  detalhes: string;
  testId?: string;
  children: React.ReactNode;
}) {
  const [aberta, setAberta] = React.useState(false);
  const foto = useFotoDaCarta(tema, carta);
  return (
    <section
      data-testid={testId}
      className="relative overflow-hidden rounded-3xl border border-[#e7d9b8]/25 bg-gradient-to-br from-[#3a2c12] via-[#134238] to-[#0d3229] p-5 shadow-[0_24px_50px_-28px_rgba(0,0,0,0.95)]"
    >
      {foto ? (
        <CartaReal foto={foto} classe="absolute right-4 top-5 w-[26%] max-w-[120px] rotate-[6deg]" />
      ) : (
        <Ilustracao tema={tema} classe="pointer-events-none absolute -right-6 -top-4 size-48 opacity-90 drop-shadow-[0_0_30px_rgba(231,217,184,0.35)]" />
      )}
      <div className="relative max-w-[70%]">
        <span className="inline-flex items-center rounded-full border border-[#e7d9b8]/40 bg-[#e7d9b8]/10 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#e7d9b8]">
          {sobretitulo}
        </span>
        <h2 className={`${SERIF} mt-3 text-[30px] leading-[1.05] text-[#f6f0e4]`}>{titulo}</h2>
        {linha ? <p className="mt-2 line-clamp-3 text-[14px] leading-snug text-[#d9e2d6]">{linha}</p> : null}
        <p className={`${SERIF} mt-3 text-[24px] text-[#efe3c4]`}>{preco}</p>
        {prova ? <p className="mt-1 text-[13px] text-[#d9e2d6]" data-testid="area-prova-do-destaque">{prova}</p> : null}
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <a
          href={comprar.href}
          className="inline-flex h-12 items-center rounded-full bg-[#e7d9b8] px-6 text-[15px] font-semibold text-[#0f231e] transition hover:brightness-110"
          data-testid="area-destaque-comprar"
        >
          {comprar.rotulo}
        </a>
        <button
          type="button"
          onClick={() => setAberta(true)}
          className="inline-flex h-12 items-center rounded-full border border-white/20 bg-white/[0.06] px-5 text-[15px] font-semibold text-[#f2eadb] transition hover:bg-white/[0.1]"
          data-testid="area-destaque-detalhes"
        >
          {detalhes}
        </button>
      </div>
      {aberta ? <Gaveta titulo={titulo} fechar={() => setAberta(false)}>{children}</Gaveta> : null}
    </section>
  );
}

/** A gaveta: sobe da base, escurece o fundo, fecha no X, no fundo e no Esc. */
export function Gaveta({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: React.ReactNode }) {
  const dialogo = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const el = dialogo.current;
    const focoAnterior = document.activeElement;
    if (el && !el.open) el.showModal();
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      el?.close();
      document.body.style.overflow = antes;
      if (focoAnterior instanceof HTMLElement && focoAnterior.isConnected) focoAnterior.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={dialogo} onCancel={(e) => { e.preventDefault(); fechar(); }} onClose={fechar} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none items-end justify-center border-0 bg-transparent p-0 text-[#f6f0e4] backdrop:bg-transparent open:flex" aria-label={titulo} data-testid="area-gaveta">
      <button type="button" aria-label="Fechar" tabIndex={-1} onClick={fechar} className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" />
      <div className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-[28px] border-t border-[#e7d9b8]/25 bg-[#0b2e26] px-4 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-3 shadow-[0_-24px_60px_-20px_rgba(0,0,0,0.9)] [animation:gaveta-sobe_.28s_ease-out] motion-reduce:[animation:none]">
        <style>{"@keyframes gaveta-sobe{from{transform:translateY(40px);opacity:.6}to{transform:none;opacity:1}}"}</style>
        {/* O topo da gaveta tem altura própria: o X não pode cair por cima do cartão que vem embaixo. */}
        <div className="sticky top-0 z-10 -mx-4 flex h-12 items-center justify-center bg-[#0b2e26]/95 px-4 backdrop-blur">
          <span aria-hidden className="h-1.5 w-10 rounded-full bg-white/15" />
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            className="absolute right-3 top-1.5 flex size-9 items-center justify-center rounded-full bg-white/[0.06] text-[#c4d3c5]"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="mt-2 space-y-4">{children}</div>
      </div>
    </dialog>
  );
}

/** Uma linha discreta de ação, para o que não é vitrine (pedir algo, contribuir). */
export function LinhaDaVitrine({ titulo, linha, icone, testId, children }: { titulo: string; linha?: string; icone: NomeDoIcone; testId?: string; children: React.ReactNode }) {
  const [aberta, setAberta] = React.useState(false);
  const Icone = ICONES[icone];
  return (
    <>
      <button
        type="button"
        onClick={() => setAberta(true)}
        data-testid={testId}
        className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 text-left transition hover:bg-white/[0.06]"
      >
        <Icone className="size-5 shrink-0 text-[#e7d9b8]" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-[#f2eadb]">{titulo}</span>
          {linha ? <span className="block truncate text-[13px] text-[#9db5a6]">{linha}</span> : null}
        </span>
        <ChevronRight className="size-4 shrink-0 text-[#9db5a6]" aria-hidden />
      </button>
      {aberta ? <Gaveta titulo={titulo} fechar={() => setAberta(false)}>{children}</Gaveta> : null}
    </>
  );
}
