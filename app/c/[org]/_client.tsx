"use client";
/**
 * As partes da área do cliente que precisam do navegador: entrar por código,
 * contar qual serviço apareceu na tela, ouvir o que a pessoa deseja e guardar
 * o e-mail dela. Sem biblioteca de formulário: são três campos.
 *
 * A aparência (paleta, cartões, botões) vem de `_tema.ts`.
 */
import * as React from "react";
import { ArrowRight, ArrowUp, BookOpen, Cake, Check, KeyRound, Mail, MessagesSquare, Sparkles } from "@/components/area/icones";
import { LevarAMesa } from "./_mesa";

import { EVENTO_DE_VALOR } from "@/lib/area-do-cliente/avisos";
import { EVENTO_CARTA_REVELADA, EVENTO_DIARIO_SALVO } from "@/lib/area-do-cliente/ritual";

import { BOTAO, CAMPO, CARTAO, DETALHE, SERIF, SOBRETITULO, TEXTO_SUAVE } from "./_tema";

export { CAMPO };

/** Textos já traduzidos no servidor (`page.tsx`): o navegador do cliente não tem o provedor de idioma da equipe. */
export interface TextosDaArea {
  entrarComGoogle: string;
  ouComCodigo: string;
  googleFalhou: string;
  guardarComGoogle: string;
  seuEmail: string;
  receberCodigo: string;
  enviando: string;
  codigoEnviadoAntes: string;
  codigo: string;
  entrar: string;
  entrando: string;
  usarOutroEmail: string;
  semConexao: string;
  naoFoiPossivel: string;
  desejoTitulo: string;
  desejoObrigada: string;
  desejoExemplo: string;
  enviar: string;
  guardeSeuAcesso: string;
  comSeuEmail: string;
  salvar: string;
  prontoEntreCom: string;
  faleComAGente: string;
  faleComAGenteConvite: string;
  escrevaAqui: string;
  voce: string;
  nos: string;
  enviada: string;
  conversaGuardada: string;
  conversaGuardadaConvite: string;
  verConversaInteira: string;
  mostrarMenos: string;
  revelar: string;
  cartaDoDia: string;
  seuDiario: string;
  diarioConvite: string;
  diarioExemplo: string;
  salvo: string;
  aniversarioTitulo: string;
  aniversarioConvite: string;
  aniversarioObrigada: string;
  circuloConvite: string;
  por30Dias: string;
  pagarComPix: string;
  pagarComCartao: string;
  copiarCodigo: string;
  codigoCopiado: string;
  depoisDePagar: string;
  voceEstaNoCirculo: string;
  renovar: string;
  conteudoPreparando: string;
  perguntaDoMes: string;
  perguntaExemplo: string;
  perguntar: string;
  consultando: string;
  respostaChegando: string;
  tentarDeNovo: string;
}

async function postar(url: string, corpo: unknown, tx?: TextosDaArea): Promise<{ ok: boolean; mensagem?: string; data?: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      credentials: "same-origin",
    });
    if (res.ok) {
      // O corpo é extra (a sequência da carta, por exemplo): ilegível não desfaz o envio que deu certo.
      let data: Record<string, unknown> | undefined;
      try {
        data = ((await res.json()) as { data?: Record<string, unknown> } | null)?.data;
      } catch {
        data = undefined;
      }
      return { ok: true, data };
    }
    const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, mensagem: json?.error?.message ?? tx?.naoFoiPossivel };
  } catch {
    return { ok: false, mensagem: tx?.semConexao };
  }
}

/** O título de uma seção: a linha dourada pequena e o nome com serifa. */
export function TituloDaSecao({
  sobre,
  titulo,
  icone,
  id,
}: {
  sobre?: string;
  titulo: string;
  icone?: React.ReactNode;
  id?: string;
}) {
  return (
    <div>
      {sobre ? <p className={SOBRETITULO}>{sobre}</p> : null}
      <h2 id={id} className={`${SERIF} mt-1 flex items-center gap-2 text-[22px] leading-tight text-[#f6f0e4]`}>
        {icone ? <span className="text-[#e7d9b8]" aria-hidden>{icone}</span> : null}
        {titulo}
      </h2>
    </div>
  );
}

function Erro({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-3 rounded-2xl bg-[#f3a493]/10 px-4 py-2.5 text-sm text-[#f3a493]">
      {children}
    </p>
  );
}

/**
 * O botão do Google: um link de verdade (navegação de topo), não `fetch` — o Google exige a página inteira, e o
 * cookie do nonce precisa ir e voltar com ela. Só aparece quando a instalação tem o app OAuth da área.
 */
function BotaoDoGoogle({ slug, rotulo }: { slug: string; rotulo: string }) {
  return (
    <a
      href={`/api/v1/area/publica/${slug}/google`}
      data-testid="area-entrar-google"
      className="flex w-full items-center justify-center gap-3 rounded-full bg-white px-5 py-3 text-[15px] font-semibold text-[#1f1f1f] shadow-sm transition hover:bg-white/90"
    >
      <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {rotulo}
    </a>
  );
}

export function EntrarNaArea({
  slug,
  cor,
  tx,
  google = false,
  googleFalhou = false,
}: {
  slug: string;
  cor: string;
  tx: TextosDaArea;
  google?: boolean;
  googleFalhou?: boolean;
}) {
  const [etapa, setEtapa] = React.useState<"email" | "codigo">("email");
  const [email, setEmail] = React.useState("");
  const [codigo, setCodigo] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  const pedirCodigo = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    const r = await postar(`/api/v1/area/publica/${slug}/codigo`, { email }, tx);
    setEnviando(false);
    if (r.ok) setEtapa("codigo");
    else setErro(r.mensagem ?? null);
  };

  const confirmar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    const r = await postar(`/api/v1/area/publica/${slug}/codigo/confirmar`, { email, codigo }, tx);
    setEnviando(false);
    if (r.ok) window.location.reload();
    else setErro(r.mensagem ?? null);
  };

  return (
    <div className={`${CARTAO} mt-8`}>
      {etapa === "email" && google ? (
        <div className="mb-5 space-y-4">
          <BotaoDoGoogle slug={slug} rotulo={tx.entrarComGoogle} />
          {googleFalhou ? <Erro>{tx.googleFalhou}</Erro> : null}
          <p className="text-center text-xs uppercase tracking-[0.18em] text-[#9db5a6]">{tx.ouComCodigo}</p>
        </div>
      ) : null}
      {etapa === "email" ? (
        <form onSubmit={pedirCodigo} className="space-y-4" data-testid="area-entrar-email">
          <label className="block">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Mail className="size-4 text-[#e7d9b8]" aria-hidden />
              {tx.seuEmail}
            </span>
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`mt-2 ${CAMPO}`}
              placeholder="voce@email.com"
            />
          </label>
          <button type="submit" disabled={enviando} className={`${BOTAO} w-full`} style={{ background: cor, color: "#0f231e" }}>
            {enviando ? tx.enviando : tx.receberCodigo}
          </button>
        </form>
      ) : (
        <form onSubmit={confirmar} className="space-y-4" data-testid="area-entrar-codigo">
          <p className={TEXTO_SUAVE}>{tx.codigoEnviadoAntes}</p>
          <p className="rounded-2xl bg-white/[0.06] px-4 py-2.5 text-sm font-semibold">{email}</p>
          <label className="block">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="size-4 text-[#e7d9b8]" aria-hidden />
              {tx.codigo}
            </span>
            <input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
              className={`mt-2 text-center text-2xl tracking-[0.5em] ${CAMPO}`}
            />
          </label>
          <button
            type="submit"
            disabled={enviando || codigo.length !== 6}
            className={`${BOTAO} w-full`}
            style={{ background: cor, color: "#0f231e" }}
          >
            {enviando ? tx.entrando : tx.entrar}
          </button>
          <button type="button" onClick={() => setEtapa("email")} className="w-full text-sm text-[#c4d3c5] underline underline-offset-4">
            {tx.usarOutroEmail}
          </button>
        </form>
      )}
      {erro ? <Erro>{erro}</Erro> : null}
    </div>
  );
}

/**
 * Conta ao painel cada serviço que APARECEU na tela (metade dele visível), uma
 * vez por serviço. "Viu e não clicou" só existe se "viu" for medido.
 */
export function VitrineObservada({ slug, children }: { slug: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const raiz = ref.current;
    if (!raiz || typeof IntersectionObserver === "undefined") return;
    const contados = new Set<string>();
    const obs = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          const id = (e.target as HTMLElement).dataset.servicoId;
          if (!e.isIntersecting || !id || contados.has(id)) continue;
          contados.add(id);
          void postar(`/api/v1/area/publica/${slug}/eventos`, { tipo: "servico_visto", servico_id: id });
        }
      },
      { threshold: 0.5 },
    );
    raiz.querySelectorAll<HTMLElement>("[data-servico-id]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [slug]);
  return <div ref={ref}>{children}</div>;
}

export function DesejoDoCliente({ slug, cor, tx }: { slug: string; cor: string; tx: TextosDaArea }) {
  const [texto, setTexto] = React.useState("");
  const [estado, setEstado] = React.useState<"aberto" | "enviando" | "enviado">("aberto");
  const [erro, setErro] = React.useState<string | null>(null);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEstado("enviando");
    setErro(null);
    const r = await postar(`/api/v1/area/publica/${slug}/eventos`, { tipo: "desejo", texto: texto.trim() }, tx);
    if (r.ok) setEstado("enviado");
    else {
      setEstado("aberto");
      setErro(r.mensagem ?? null);
    }
  };

  return (
    <section className={CARTAO} data-testid="area-desejo">
      <TituloDaSecao titulo={tx.desejoTitulo} icone={<Sparkles className="size-5" />} />
      {estado === "enviado" ? (
        <p role="status" className="mt-4 flex items-center gap-2 text-[15px] text-[#8fd6a8]">
          <Check className="size-4" aria-hidden />
          {tx.desejoObrigada}
        </p>
      ) : (
        <form onSubmit={enviar} className="mt-4 space-y-3">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={280}
            rows={3}
            required
            className={CAMPO}
            placeholder={tx.desejoExemplo}
            aria-label={tx.desejoTitulo}
          />
          <button
            type="submit"
            disabled={estado === "enviando" || texto.trim() === ""}
            className={BOTAO}
            style={{ background: cor, color: "#0f231e" }}
          >
            {estado === "enviando" ? tx.enviando : tx.enviar}
          </button>
          {erro ? <Erro>{erro}</Erro> : null}
        </form>
      )}
    </section>
  );
}

/** Pedido discreto: uma faixa, não um cartão gritando no meio da página. */
export function EmailDoCliente({ slug, cor, tx, google = false }: { slug: string; cor: string; tx: TextosDaArea; google?: boolean }) {
  const [email, setEmail] = React.useState("");
  const [estado, setEstado] = React.useState<"aberto" | "enviando" | "salvo">("aberto");
  const [erro, setErro] = React.useState<string | null>(null);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEstado("enviando");
    setErro(null);
    const r = await postar(`/api/v1/area/publica/${slug}/email`, { email }, tx);
    if (r.ok) setEstado("salvo");
    else {
      setEstado("aberto");
      setErro(r.mensagem ?? null);
    }
  };

  if (estado === "salvo") {
    return (
      <p role="status" className="flex items-center gap-2 rounded-3xl border border-[#2f6b4a] bg-[#1e3a2c] px-5 py-4 text-[15px] text-[#8fd6a8]">
        <Check className="size-4 shrink-0" aria-hidden />
        <span>
          {tx.prontoEntreCom} <strong>{email}</strong>
        </span>
      </p>
    );
  }
  return (
    <section className="rounded-3xl border border-dashed border-white/15 bg-white/[0.05] px-5 py-5" data-testid="area-email">
      <p className="flex items-center gap-2 text-[15px] font-semibold">
        <KeyRound className="size-4 text-[#e7d9b8]" aria-hidden />
        {tx.guardeSeuAcesso}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-[#c4d3c5]">{tx.comSeuEmail}</p>
      {google ? (
        <div className="mt-3">
          <BotaoDoGoogle slug={slug} rotulo={tx.guardarComGoogle} />
        </div>
      ) : null}
      <form onSubmit={salvar} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          aria-label={tx.seuEmail}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={CAMPO}
          placeholder="voce@email.com"
        />
        <button type="submit" disabled={estado === "enviando"} className={`${BOTAO} shrink-0`} style={{ background: cor, color: "#0f231e" }}>
          {estado === "enviando" ? tx.enviando : tx.salvar}
        </button>
      </form>
      {erro ? <Erro>{erro}</Erro> : null}
    </section>
  );
}

/** O verso das cartas: noite, moldura dourada e uma estrela no centro. */
function VersoDaCarta() {
  return (
    <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-[#0f231e] bg-[radial-gradient(circle_at_50%_40%,rgba(231,217,184,0.28),transparent_60%)] shadow-[0_14px_30px_-14px_rgba(11,46,38,0.8)] [backface-visibility:hidden]">
      <span className="absolute inset-2 rounded-xl border border-[#e7d9b8]/60" />
      <span className="absolute inset-3.5 rounded-lg border border-[#e7d9b8]/25" />
      <svg viewBox="0 0 160 240" className="absolute inset-0 size-full text-[#e7d9b8]" fill="none" aria-hidden="true">
        <ellipse cx="80" cy="120" rx="52" ry="82" stroke="currentColor" strokeOpacity=".25" />
        <circle cx="80" cy="120" r="40" stroke="currentColor" strokeOpacity=".5" />
        <circle cx="80" cy="120" r="31" stroke="currentColor" strokeOpacity=".2" strokeDasharray="2 5" />
        <path d="M80 62v18m0 80v18M22 120h18m80 0h18M40 80l12 12m56 56 12 12M40 160l12-12m56-56 12-12" stroke="currentColor" strokeOpacity=".55" />
        <path d="m80 91 7 22 22 7-22 7-7 22-7-22-22-7 22-7Z" fill="currentColor" fillOpacity=".85" />
        <path d="m80 32 3 6-3 6-3-6Zm0 164 3 6-3 6-3-6Z" fill="currentColor" />
      </svg>
    </span>
  );
}

/**
 * A carta do dia começa virada para baixo: o gesto de revelar é o que faz a
 * pessoa voltar amanhã. A revelação conta no painel uma vez por dia.
 */
export function CartaDoDia({
  slug,
  cor,
  tx,
  cartaId,
  nome,
  mensagem,
  foto,
  jaRevelada = false,
  ponte = null,
}: {
  slug: string;
  cor: string;
  tx: TextosDaArea;
  cartaId: number;
  nome: string;
  mensagem: string;
  foto: string | null;
  /**
   * O passo seguinte à carta (o pico de valor do dia): levar a carta como pergunta à Mesa de leituras. Ausente =
   * sem Mesa na área, nada aparece.
   */
  ponte?: { texto: string; pergunta: string } | null;
  /** Ela já virou a carta hoje (outra visita): abre virada, sem contar de novo. */
  jaRevelada?: boolean;
}) {
  const [revelada, setRevelada] = React.useState(jaRevelada);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const revelar = async () => {
    if (revelada || enviando) return;
    setEnviando(true);
    setErro(null);
    const r = await postar(`/api/v1/area/publica/${slug}/eventos`, { tipo: "carta_do_dia", carta: cartaId }, tx);
    setEnviando(false);
    if (!r.ok) {
      setErro(r.mensagem ?? tx.naoFoiPossivel);
      return;
    }
    setRevelada(true);
    // Um toque curto no celular que vibra (Android): o gesto vira cerimônia. Sem suporte, nada acontece.
    navigator.vibrate?.(18);
    // O detalhe leva a sequência de dias que a rota devolveu (`_sequencia.tsx`).
    window.dispatchEvent(new CustomEvent(EVENTO_CARTA_REVELADA, { detail: r.data?.sequencia }));
    // Acabou de ver valor: é a hora de convidar para o aviso diário (depois de a carta virar).
    window.setTimeout(() => window.dispatchEvent(new Event(EVENTO_DE_VALOR)), 2500);
  };
  return (
    <section className={`${CARTAO} relative overflow-hidden text-center`} data-testid="area-carta-do-dia">
      <style>{`@keyframes carta-respira{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}.carta-respira{animation:carta-respira 3.2s ease-in-out infinite}@keyframes carta-sobe{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}.carta-sobe{animation:carta-sobe .6s .35s cubic-bezier(.2,.8,.2,1) both}@media (prefers-reduced-motion:reduce){.carta-respira,.carta-sobe{animation:none}}`}</style>
      {/* A luz atrás da carta: acende quando ela vira. */}
      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-24 size-72 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(231,217,184,0.28),transparent_65%)] transition-opacity duration-1000 motion-reduce:transition-none"
        style={{ opacity: revelada ? 1 : 0.35 }}
      />
      <p className={`relative ${SOBRETITULO}`}>{tx.cartaDoDia}</p>
      <div className="relative mt-5 flex flex-col items-center gap-5">
        <button
          type="button"
          onClick={() => void revelar()}
          disabled={revelada || enviando}
          aria-busy={enviando}
          aria-label={tx.revelar}
          data-testid="area-revelar-carta"
          className={`relative aspect-[3/5] w-44 shrink-0 [perspective:1100px] focus-visible:outline-2 focus-visible:outline-offset-4 active:scale-[0.97] disabled:cursor-default sm:w-48 ${revelada ? "" : "carta-respira"}`}
          style={{ outlineColor: cor }}
        >
          <span
            className={`absolute inset-0 transition-transform duration-[900ms] [transition-timing-function:cubic-bezier(.3,.7,.2,1)] [transform-style:preserve-3d] motion-reduce:transition-none ${
              revelada ? "[transform:rotateY(180deg)]" : ""
            }`}
          >
            <VersoDaCarta />
            <span className="absolute inset-0 overflow-hidden rounded-2xl bg-[#0f231e] shadow-[0_14px_30px_-14px_rgba(11,46,38,0.8)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
              {foto ? (
                // eslint-disable-next-line @next/next/no-img-element -- carta pela rota /carta da área, sem otimizador
                <img src={foto} alt={nome} className="size-full object-cover" />
              ) : (
                <span className={`${SERIF} flex size-full items-center justify-center p-3 text-center text-lg text-[#f6f0e4]`}>{nome}</span>
              )}
            </span>
          </span>
        </button>
        <div className="min-w-0 max-w-sm" aria-live="polite">
          {revelada ? (
            <>
              <div className={jaRevelada ? undefined : "carta-sobe"}>
                <p className={`${SERIF} text-[30px] leading-snug`} data-testid="area-carta-nome">
                  {nome}
                </p>
                <p className={`mt-2 ${TEXTO_SUAVE}`}>{mensagem}</p>
              </div>
              {ponte ? (
                <LevarAMesa
                  pergunta={ponte.pergunta}
                  testId="area-carta-perguntar"
                  className={`${jaRevelada ? "" : "carta-sobe"} mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#e7d9b8]/45 px-5 text-[15px] font-semibold text-[#efe3c4] transition hover:bg-white/[0.05] active:scale-[0.98] motion-reduce:transition-none`}
                >
                  {ponte.texto}
                  <ArrowRight className="size-4" aria-hidden />
                </LevarAMesa>
              ) : null}
            </>
          ) : (
            <p className={TEXTO_SUAVE}>{enviando ? tx.enviando : tx.revelar}</p>
          )}
        </div>
      </div>
      {erro ? <Erro>{erro}</Erro> : null}
    </section>
  );
}

export function DiarioDoCliente({
  slug,
  cor,
  tx,
  entradas,
}: {
  slug: string;
  cor: string;
  tx: TextosDaArea;
  entradas: Array<{ id: string; texto: string; quando: string }>;
}) {
  const [lista, setLista] = React.useState(entradas);
  const [texto, setTexto] = React.useState("");
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const res = await fetch(`/api/v1/area/publica/${slug}/diario`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: texto.trim() }),
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as { data?: { id: string; texto: string; created_at: string }; error?: { message?: string } } | null;
      if (!res.ok || !json?.data) {
        setErro(json?.error?.message ?? tx.naoFoiPossivel);
      } else {
        setLista((l) => [{ id: json.data!.id, texto: json.data!.texto, quando: "" }, ...l].slice(0, 10));
        setTexto("");
        window.dispatchEvent(new CustomEvent(EVENTO_DIARIO_SALVO, { detail: { id: json.data.id, texto: json.data.texto, quando: json.data.created_at } }));
      }
    } catch {
      setErro(tx.semConexao);
    }
    setEnviando(false);
  };

  return (
    <section className={CARTAO} data-testid="area-diario">
      <TituloDaSecao titulo={tx.seuDiario} icone={<BookOpen className="size-5" />} />
      <p className={`mt-2 ${TEXTO_SUAVE}`}>{tx.diarioConvite}</p>
      <form onSubmit={salvar} className="mt-4 space-y-3">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={2000}
          rows={4}
          required
          className={`${CAMPO} bg-[repeating-linear-gradient(transparent,transparent_31px,rgba(231,217,184,0.12)_31px,rgba(231,217,184,0.12)_32px)] [background-position:0_12px] leading-8`}
          placeholder={tx.diarioExemplo}
          aria-label={tx.seuDiario}
        />
        <button type="submit" disabled={enviando || texto.trim() === ""} className={BOTAO} style={{ background: cor, color: "#0f231e" }}>
          {enviando ? tx.enviando : tx.salvar}
        </button>
        {erro ? <Erro>{erro}</Erro> : null}
      </form>
      {lista.length > 0 ? (
        <ul className="mt-5 space-y-4 border-t border-white/10 pt-4">
          {lista.map((d) => (
            <li key={d.id} className="border-l-2 border-[#e7d9b8] pl-4">
              {d.quando ? <span className={`block ${DETALHE}`}>{d.quando}</span> : null}
              <span className={`${SERIF} mt-0.5 block whitespace-pre-line text-[16px] leading-relaxed text-[#f2eadb]`}>{d.texto}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function AniversarioDoCliente({ slug, cor, tx }: { slug: string; cor: string; tx: TextosDaArea }) {
  const [data, setData] = React.useState("");
  const [estado, setEstado] = React.useState<"aberto" | "enviando" | "salvo">("aberto");
  const [erro, setErro] = React.useState<string | null>(null);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEstado("enviando");
    setErro(null);
    const r = await postar(`/api/v1/area/publica/${slug}/aniversario`, { data }, tx);
    if (r.ok) setEstado("salvo");
    else {
      setEstado("aberto");
      setErro(r.mensagem ?? null);
    }
  };

  if (estado === "salvo") {
    return (
      <p role="status" className="flex items-center gap-2 rounded-3xl border border-[#2f6b4a] bg-[#1e3a2c] px-5 py-4 text-[15px] text-[#8fd6a8]">
        <Check className="size-4 shrink-0" aria-hidden />
        {tx.aniversarioObrigada}
      </p>
    );
  }
  return (
    <section className={CARTAO} data-testid="area-aniversario">
      <TituloDaSecao titulo={tx.aniversarioTitulo.replace(/\s*🎂\s*$/u, "")} icone={<Cake className="size-5" />} />
      <p className={`mt-2 ${TEXTO_SUAVE}`}>{tx.aniversarioConvite}</p>
      <form onSubmit={salvar} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input type="date" required value={data} onChange={(e) => setData(e.target.value)} className={CAMPO} aria-label={tx.aniversarioTitulo} />
        <button type="submit" disabled={estado === "enviando" || data === ""} className={`${BOTAO} shrink-0`} style={{ background: cor, color: "#0f231e" }}>
          {tx.salvar}
        </button>
      </form>
      {erro ? <Erro>{erro}</Erro> : null}
    </section>
  );
}

type MensagemDaTela = { id: string; autor: "cliente" | "equipe"; texto: string; quando: string };

/**
 * "Fale com a gente" de dentro da área: a pessoa escreve, a equipe responde no
 * painel, e a resposta aparece aqui. Enquanto a página está aberta, as
 * respostas são buscadas a cada 20 segundos.
 */
export function FaleComAGente({
  slug,
  cor,
  tx,
  inicial,
  idioma = "pt-BR",
  fuso = "UTC",
}: {
  slug: string;
  cor: string;
  tx: TextosDaArea;
  inicial: MensagemDaTela[];
  idioma?: string;
  fuso?: string;
}) {
  const [mensagens, setMensagens] = React.useState(inicial);
  const [texto, setTexto] = React.useState("");
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [enviada, setEnviada] = React.useState(false);
  const lista = React.useRef<HTMLUListElement>(null);

  React.useEffect(() => {
    let vivo = true;
    const buscar = async () => {
      try {
        const res = await fetch(`/api/v1/area/publica/${slug}/mensagens`, { credentials: "same-origin", cache: "no-store" });
        const json = (await res.json().catch(() => null)) as { data?: MensagemDaTela[] } | null;
        if (vivo && res.ok && json?.data) setMensagens(json.data);
      } catch {
        // Sem rede agora: tenta de novo na próxima volta.
      }
    };
    const id = window.setInterval(() => void buscar(), 20_000);
    return () => {
      vivo = false;
      window.clearInterval(id);
    };
  }, [slug]);

  // A conversa abre na última mensagem, como em qualquer aplicativo de conversa.
  React.useEffect(() => {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [mensagens.length]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    setEnviada(false);
    try {
      const res = await fetch(`/api/v1/area/publica/${slug}/mensagens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: texto.trim() }),
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as { data?: MensagemDaTela; error?: { message?: string } } | null;
      if (res.ok && json?.data) {
        setMensagens((m) => [...m, json.data as MensagemDaTela]);
        setTexto("");
        setEnviada(true);
      } else setErro(json?.error?.message ?? tx.naoFoiPossivel);
    } catch {
      setErro(tx.semConexao);
    }
    setEnviando(false);
  };

  return (
    <section className={CARTAO} data-testid="area-fale-com-a-gente">
      <TituloDaSecao titulo={tx.faleComAGente} icone={<MessagesSquare className="size-5" />} />
      <p className={`mt-2 ${TEXTO_SUAVE}`}>{tx.faleComAGenteConvite}</p>
      {mensagens.length > 0 ? (
        <ul
          ref={lista}
          className="mt-4 max-h-80 space-y-2 overflow-y-auto rounded-2xl bg-[#0b2e26] p-3"
          aria-label={tx.conversaGuardada}
        >
          {mensagens.map((m) => (
            <li key={m.id} className={m.autor === "cliente" ? "flex justify-end" : "flex justify-start"}>
              <span
                className={
                  m.autor === "cliente"
                    ? "max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md px-3.5 py-2 text-[15px] text-white shadow-sm"
                    : "max-w-[85%] whitespace-pre-line rounded-2xl rounded-bl-md border border-white/10 bg-[#134238] px-3.5 py-2 text-[15px] shadow-sm"
                }
                style={m.autor === "cliente" ? { background: cor } : undefined}
              >
                <span className="mb-0.5 block text-[11px] font-semibold opacity-70">{m.autor === "cliente" ? tx.voce : tx.nos}</span>
                {m.texto}
                <time dateTime={m.quando} className="mt-1 block text-right text-[11px] opacity-70">
                  {new Intl.DateTimeFormat(idioma, { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(m.quando))}
                </time>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={enviar} className="mt-4">
        <div className="flex items-end gap-2 rounded-3xl border border-white/15 bg-white/[0.05] p-1.5 pl-4 transition focus-within:border-[#a8842f] focus-within:bg-[#134238] focus-within:ring-4 focus-within:ring-[#e7d9b8]/15">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && texto.trim() !== "" && !enviando) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            maxLength={2000}
            rows={1}
            required
            className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent py-2.5 text-base text-[#f6f0e4] placeholder:text-[#7f9a8b] outline-hidden [field-sizing:content]"
            placeholder={tx.escrevaAqui}
            aria-label={tx.escrevaAqui}
            data-testid="area-fale-texto"
          />
          <button
            type="submit"
            disabled={enviando || texto.trim() === ""}
            aria-label={tx.enviar}
            title={tx.enviar}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-white transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 motion-reduce:transition-none"
            style={{ background: cor, color: "#0f231e" }}
          >
            <ArrowUp className="size-5" strokeWidth={2.5} aria-hidden />
          </button>
        </div>
        {enviando ? <p className={`mt-2 ${DETALHE}`}>{tx.enviando}</p> : null}
        {enviada ? (
          <p role="status" className="mt-2 text-sm text-[#8fd6a8]">
            {tx.enviada}
          </p>
        ) : null}
        {erro ? <Erro>{erro}</Erro> : null}
      </form>
    </section>
  );
}

/**
 * A conversa de WhatsApp com a empresa, só para ler. Começa mostrando as
 * últimas falas; "Ver a conversa inteira" abre o resto.
 */
const FALAS_INICIAIS = 6;

export function ConversaGuardada({
  tx,
  empresa,
  falas,
}: {
  tx: TextosDaArea;
  empresa: string;
  falas: Array<{ id: string; de: "voce" | "empresa"; texto: string; quando: string }>;
}) {
  const [inteira, setInteira] = React.useState(false);
  const visiveis = inteira ? falas : falas.slice(-FALAS_INICIAIS);
  return (
    <section className={CARTAO} data-testid="area-conversa">
      <TituloDaSecao titulo={tx.conversaGuardada} />
      <p className={`mt-2 ${TEXTO_SUAVE}`}>{tx.conversaGuardadaConvite}</p>
      <div className="relative mt-4">
        <ul
          className={`space-y-2 rounded-2xl bg-[#0b2e26] p-3 ${inteira ? "max-h-[70vh] overflow-y-auto" : ""}`}
        >
          {visiveis.map((f, i) => {
            const anterior = visiveis[i - 1];
            const mesmoAutor = anterior?.de === f.de;
            return (
              <li key={f.id} className={`${f.de === "voce" ? "flex justify-end" : "flex justify-start"} ${mesmoAutor ? "" : "pt-1"}`}>
                <span
                  className={
                    f.de === "voce"
                      ? "max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md bg-[#1e3a2c] px-3.5 py-2 text-[15px] leading-relaxed text-[#8fd6a8]"
                      : "max-w-[85%] whitespace-pre-line rounded-2xl rounded-bl-md border border-white/10 bg-[#134238] px-3.5 py-2 text-[15px] leading-relaxed"
                  }
                >
                  {mesmoAutor ? null : (
                    <span className={`mb-0.5 block text-[11px] font-semibold ${f.de === "voce" ? "text-[#8fd6a8]" : "text-[#e7d9b8]"}`}>
                      {f.de === "voce" ? tx.voce : empresa} <span className="font-normal opacity-70">· {f.quando}</span>
                    </span>
                  )}
                  {f.texto}
                </span>
              </li>
            );
          })}
        </ul>
        {!inteira && falas.length > FALAS_INICIAIS ? (
          <span className="pointer-events-none absolute inset-x-0 top-0 h-12 rounded-t-2xl bg-gradient-to-b from-[#0b2e26] to-transparent" />
        ) : null}
      </div>
      {falas.length > FALAS_INICIAIS ? (
        <button
          type="button"
          onClick={() => setInteira((v) => !v)}
          className="mt-3 text-sm font-semibold text-[#e7d9b8] underline decoration-[#e7d9b8] decoration-2 underline-offset-4"
        >
          {inteira ? tx.mostrarMenos : `${tx.verConversaInteira} (${falas.length})`}
        </button>
      ) : null}
    </section>
  );
}
