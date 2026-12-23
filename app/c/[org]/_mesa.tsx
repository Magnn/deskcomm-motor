"use client";
/**
 * A MESA DE LEITURAS na área do cliente: escolher a modalidade, perguntar, pagar ali mesmo, embaralhar, tocar
 * três cartas e ver a leitura chegar no chat.
 *
 * O ritual é da tela; quem decide as cartas é o servidor (`sortearCartas`) e quem libera é o aviso de
 * pagamento da Stripe. A leitura é automática e a tela diz isso no topo — a cigana de verdade é outro caminho,
 * pelo WhatsApp, oferecido ao fim da leitura.
 *
 * Com os créditos ligados (`_carteira.tsx`), a leitura sai com um toque pelo saldo; Pix e cartão continuam
 * para quem não quer pacote.
 *
 * Contenção combinada com o dono: há limite de leituras por dia, e o fim de uma leitura não oferece "mais uma"
 * — só voltar à mesa ou conversar com uma cigana.
 */
import * as React from "react";

import { Check, Copy, CreditCard, Gift, Loader2, MessageCircle, Pause, Play, QrCode, Sparkles, WalletCards } from "@/components/area/icones";

import { copyToClipboard } from "@/lib/clipboard";

import { EVENTO_DE_VALOR, EVENTO_PERGUNTAR } from "@/lib/area-do-cliente/avisos";

import { BotaoIrParaAba, IrParaAba } from "./_abas";
import { anunciarSaldo, useSaldo } from "./_carteira";
import { postarJson } from "./_circulo";
import { CartaoDeProgresso } from "./_progresso";
import { type TextosDaArea } from "./_client";
import { BOTAO, BOTAO_CONTORNO, CAMPO, CARTAO, CARTAO_NOTURNO, DETALHE, LACRE, SERIF, SOBRETITULO, SOBRETITULO_NOTURNO, TEXTO_SUAVE } from "./_tema";

export interface TextosDaMesa {
  gratisSelo: string;
  gratisExplica: string;
  gratisUsar: string;
  gratisOu: string;
  titulo: string;
  automatica: string;
  primeiraPor: string;
  leituraPor: string;
  restamHoje: string;
  limiteDoDia: string;
  suaPergunta: string;
  dicaDaPergunta: string;
  pagarComPix: string;
  pagarComCartao: string;
  esperandoPagamento: string;
  copiarCodigo: string;
  codigoCopiado: string;
  embaralhando: string;
  recebeTitulo: string;
  recebeCartas: string;
  recebeLeitura: string;
  recebeVoz: string;
  recebeGuardada: string;
  respire: string;
  respireDica: string;
  pularRitual: string;
  escolhaTres: string;
  escolhidas: string;
  revelar: string;
  /** Os passos do cartão de progresso enquanto a leitura é escrita (`_progresso.tsx`). */
  passosDaLeitura: readonly [string, string, string, string];
  leituraDemorando: string;
  digitando: string;
  sintese: string;
  passo: string;
  preparando: string;
  tentarDeNovo: string;
  voltarAMesa: string;
  ciganaDeVerdade: string;
  falarComCigana: string;
  minhasLeituras: string;
  esperandoVoce: string;
  abrirAMesa: string;
  voltar: string;
  usarCreditos: string;
  creditos: string;
  seusCreditos: string;
  comprarCreditos: string;
  ouPagueSoEsta: string;
  ouvirLeitura: string;
  pausar: string;
  preparandoVoz: string;
  vozIndisponivel: string;
  vozSendoPreparada: string;
  posicoes: readonly string[];
}

export interface CartaNaMesa {
  id: number;
  nome: string;
  posicao: string;
  simbolo?: string;
  foto: string | null;
}

export interface LeituraNaMesa {
  id: string;
  modalidade: string;
  pergunta: string;
  quando: string;
  revelada: boolean;
  cartas: CartaNaMesa[];
  leitura: { cartas: string[]; sintese: string; passo: string } | null;
}

export interface MesaInicial {
  modalidades: Array<{ id: string; nome: string; preco: string; primeira: boolean; cartasNaMesa: number; creditos: number }>;
  restamHoje: number;
  /** A pergunta grátis desta semana ainda está livre (`config.leituras.gratis_semanal`). */
  gratisDaSemana: boolean;
  /** Com os créditos ligados: o saldo de partida. `null` = só Pix e cartão. */
  saldo: number | null;
  /** A leitura pode ser ouvida (voz do próprio servidor). */
  narrar: boolean;
  leituras: LeituraNaMesa[];
}

type Etapa =
  | { tipo: "inicio" }
  | { tipo: "pergunta"; modalidade: string }
  | { tipo: "pix"; leituraId: string; copiaECola: string; qrPng: string | null }
  | { tipo: "respirando"; leituraId: string; modalidade: string }
  | { tipo: "embaralhando"; leituraId: string; modalidade: string }
  | { tipo: "escolhendo"; leituraId: string; modalidade: string; escolhidas: number[] }
  | { tipo: "revelando"; leituraId: string; modalidade: string; escolhidas: number[] }
  | { tipo: "leitura"; leitura: LeituraNaMesa };

/**
 * Quando cada passo do cartão começa. Medido em produção (llm_calls `area_leitura`, 30 dias até 22/12/2026): a
 * escrita leva 4,8 s na mediana e 16 s no p90 — o último passo começa antes da mediana e fica até a leitura chegar.
 */
const PASSOS_DA_LEITURA_MS = [0, 900, 2_400, 4_500] as const;

const ANIMACOES = `
@keyframes mesa-embaralha { 0%,100% { transform: translateX(0) rotate(0) } 25% { transform: translateX(-38px) rotate(-8deg) } 75% { transform: translateX(38px) rotate(8deg) } }
@keyframes mesa-entra { from { opacity: 0; transform: translateY(14px) scale(.96) } to { opacity: 1; transform: none } }
@keyframes mesa-pulsa { 0%,100% { opacity: .35 } 50% { opacity: 1 } }
@keyframes mesa-respira { 0%,100% { transform: scale(.55); opacity: .55 } 50% { transform: scale(1); opacity: 1 } }
.mesa-respira { animation: mesa-respira 8s ease-in-out infinite }
.mesa-embaralha { animation: mesa-embaralha .55s ease-in-out infinite }
.mesa-entra { animation: mesa-entra .45s ease-out both }
.mesa-ponto { animation: mesa-pulsa 1.1s ease-in-out infinite }
.mesa-virar { transition: transform .7s cubic-bezier(.2,.7,.2,1); transform-style: preserve-3d }
.mesa-face { backface-visibility: hidden }
@media (prefers-reduced-motion: reduce) { .mesa-embaralha, .mesa-entra, .mesa-ponto, .mesa-respira { animation: none } .mesa-virar { transition: none } }
`;

function Verso({ ativa = false, numero }: { ativa?: boolean; numero?: number }) {
  return (
    <span
      className={`relative grid h-full w-full place-items-center rounded-xl border bg-[#0f231e] shadow-md transition ${ativa ? "border-[#e7d9b8] ring-2 ring-[#e7d9b8]" : "border-[#e7d9b8]/50"}`}
    >
      <span className="absolute inset-1.5 rounded-lg border border-[#e7d9b8]/30" />
      {numero ? <span className="text-sm font-bold text-[#e7d9b8]">{numero}</span> : <Sparkles className="size-4 text-[#e7d9b8]" aria-hidden />}
    </span>
  );
}

function Frente({ carta }: { carta: CartaNaMesa }) {
  if (carta.foto) {
    // eslint-disable-next-line @next/next/no-img-element -- carta pela rota /carta da área, sem otimizador; lazy porque a aba começa escondida
    return <img src={carta.foto} alt={carta.nome} loading="lazy" className="h-full w-full rounded-xl object-cover shadow-md" />;
  }
  return (
    <span className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-xl border border-[#e7d9b8]/60 bg-[#e7d9b8]/[0.08] p-1 text-center shadow-md">
      <span className="text-[11px] font-semibold text-[#e7d9b8]">{carta.id}</span>
      <span className="text-3xl" aria-hidden>
        {carta.simbolo ?? "✦"}
      </span>
      <span className="text-[11px] font-semibold leading-tight text-[#f2eadb]">{carta.nome}</span>
    </span>
  );
}

/** A carta que vira: verso enquanto `virada` é falso, frente depois. */
function CartaQueVira({ carta, virada }: { carta: CartaNaMesa; virada: boolean }) {
  return (
    <span className="block h-36 w-24 [perspective:800px]">
      <span className="mesa-virar relative block h-full w-full" style={{ transform: virada ? "rotateY(180deg)" : "none" }}>
        <span className="mesa-face absolute inset-0">
          <Verso />
        </span>
        <span className="mesa-face absolute inset-0" style={{ transform: "rotateY(180deg)" }}>
          <Frente carta={carta} />
        </span>
      </span>
    </span>
  );
}

function Bolha({ children, atraso }: { children: React.ReactNode; atraso: number }) {
  const [visivel, setVisivel] = React.useState(atraso === 0);
  React.useEffect(() => {
    if (atraso === 0) return;
    const t = window.setTimeout(() => setVisivel(true), atraso);
    return () => window.clearTimeout(t);
  }, [atraso]);
  if (!visivel) return null;
  return <div className="mesa-entra w-fit max-w-[92%] rounded-2xl rounded-tl-sm bg-white/[0.06] px-4 py-3 text-[15px] leading-relaxed text-[#f2eadb]">{children}</div>;
}

function Digitando({ ate, texto }: { ate: number; texto: string }) {
  const [ativo, setAtivo] = React.useState(true);
  React.useEffect(() => {
    const t = window.setTimeout(() => setAtivo(false), ate);
    return () => window.clearTimeout(t);
  }, [ate]);
  if (!ativo) return null;
  return (
    <p className="flex items-center gap-1 text-xs text-[#9db5a6]" aria-live="polite">
      {texto}
      <span className="mesa-ponto">•</span>
      <span className="mesa-ponto [animation-delay:.2s]">•</span>
      <span className="mesa-ponto [animation-delay:.4s]">•</span>
    </p>
  );
}

/**
 * Ouvir a leitura: o áudio é pedido assim que a leitura aparece (gerar pode levar alguns segundos), e o
 * toque só toca — o navegador do celular só deixa tocar som dentro do toque, não depois de uma espera.
 */
function OuvirLeitura({ url, tm }: { url: string; tm: TextosDaMesa }) {
  const [link, setLink] = React.useState<string | null>(null);
  const [falhou, setFalhou] = React.useState(false);
  const [preparando, setPreparando] = React.useState(false);
  const [tocando, setTocando] = React.useState(false);
  const audio = React.useRef<HTMLAudioElement | null>(null);
  React.useEffect(() => {
    let vivo = true;
    let espera: number | undefined;
    // A voz humana fica numa fila: enquanto a resposta for "preparando", pergunta de novo a cada 20 s.
    const pedir = (tentativa: number) => {
      void fetch(url, { method: "POST", credentials: "same-origin" })
        .then((r) => r.json())
        .then((j: { data?: { url?: string; preparando?: boolean } }) => {
          if (!vivo) return;
          if (j.data?.url) {
            setPreparando(false);
            setLink(j.data.url);
          } else if (j.data?.preparando && tentativa < 90) {
            setPreparando(true);
            espera = window.setTimeout(() => pedir(tentativa + 1), 20_000);
          } else setFalhou(true);
        })
        .catch(() => vivo && setFalhou(true));
    };
    pedir(0);
    return () => {
      vivo = false;
      window.clearTimeout(espera);
      audio.current?.pause();
    };
  }, [url]);
  if (falhou) return <p className="text-xs text-[#9db5a6]">{tm.vozIndisponivel}</p>;
  if (preparando) {
    return (
      <p className="flex items-center gap-2 text-xs text-[#9db5a6]" aria-live="polite" data-testid="mesa-voz-preparando">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        {tm.vozSendoPreparada}
      </p>
    );
  }
  const alternar = () => {
    if (!link) return;
    if (!audio.current) {
      audio.current = new Audio(link);
      audio.current.onended = () => setTocando(false);
    }
    if (tocando) {
      audio.current.pause();
      setTocando(false);
    } else {
      void audio.current.play().then(() => setTocando(true)).catch(() => setFalhou(true));
    }
  };
  return (
    <button
      type="button"
      onClick={alternar}
      disabled={!link}
      className="inline-flex items-center gap-2 rounded-full border border-[#e7d9b8]/60 bg-[#0f231e] px-4 py-2 text-sm font-semibold text-[#efe3c4] shadow-sm transition active:scale-[0.97] disabled:opacity-70 motion-reduce:transition-none"
      data-testid="mesa-ouvir"
    >
      {!link ? <Loader2 className="size-4 animate-spin" aria-hidden /> : tocando ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
      {!link ? tm.preparandoVoz : tocando ? tm.pausar : tm.ouvirLeitura}
    </button>
  );
}

/** A leitura no chat: as cartas viram uma a uma, e as bolhas chegam em sequência. */
function LeituraNoChat({ l, tm, animar, vozUrl }: { l: LeituraNaMesa; tm: TextosDaMesa; animar: boolean; vozUrl: string | null }) {
  const [viradas, setViradas] = React.useState(animar ? 0 : 3);
  React.useEffect(() => {
    if (!animar) return;
    const ts = [0, 1, 2].map((i) => window.setTimeout(() => setViradas(i + 1), 500 + i * 900));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [animar]);
  const passo = animar ? 2400 : 0;
  const bolhas: React.ReactNode[] = [];
  if (l.leitura) {
    l.cartas.forEach((c, i) => {
      bolhas.push(
        <Bolha key={`c${i}`} atraso={animar ? 3200 + i * passo : 0}>
          <span className="block text-xs font-semibold uppercase tracking-wide text-[#e7d9b8]">
            {c.posicao} · {c.nome}
          </span>
          <span className="mt-1 block whitespace-pre-line">{l.leitura?.cartas[i]}</span>
        </Bolha>,
      );
    });
    bolhas.push(
      <Bolha key="s" atraso={animar ? 3200 + 3 * passo : 0}>
        <span className="block text-xs font-semibold uppercase tracking-wide text-[#e7d9b8]">{tm.sintese}</span>
        <span className="mt-1 block whitespace-pre-line">{l.leitura.sintese}</span>
      </Bolha>,
    );
    bolhas.push(
      <Bolha key="p" atraso={animar ? 3200 + 4 * passo : 0}>
        <span className="block text-xs font-semibold uppercase tracking-wide text-[#e7d9b8]">{tm.passo}</span>
        <span className="mt-1 block whitespace-pre-line">{l.leitura.passo}</span>
      </Bolha>,
    );
  }
  return (
    <div className="space-y-4">
      <p className={`${SERIF} text-[19px] leading-snug text-[#f2eadb]`}>“{l.pergunta}”</p>
      {vozUrl && l.leitura ? (
        <div className="flex justify-center">
          <OuvirLeitura url={vozUrl} tm={tm} />
        </div>
      ) : null}
      <div className="flex justify-center gap-3">
        {l.cartas.map((c, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <CartaQueVira carta={c} virada={viradas > i} />
            <span className="max-w-24 text-center text-[11px] leading-tight text-[#9db5a6]">{c.posicao}</span>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {animar && l.leitura ? <Digitando ate={3200 + 4 * passo} texto={tm.digitando} /> : null}
        {bolhas}
      </div>
    </div>
  );
}

/**
 * A pergunta que espera a Mesa montar: a gaveta só monta a Mesa depois de abrir, então o evento sozinho chegaria
 * antes de haver quem o escute.
 */
let perguntaPendente: string | null = null;

/**
 * O botão que leva à Mesa com a pergunta pronta (ou vazia, para ela escrever): troca para a aba Leituras e abre a
 * gaveta da Mesa. Sem a Mesa na área, quem desenha não mostra este botão.
 */
export function LevarAMesa({ pergunta = "", className, style, children, testId }: { pergunta?: string; className?: string; style?: React.CSSProperties; children: React.ReactNode; testId?: string }) {
  const ir = React.useContext(IrParaAba);
  return (
    <button
      type="button"
      className={className}
      style={style}
      data-testid={testId}
      onClick={() => {
        ir("explorar");
        perguntaPendente = pergunta;
        window.dispatchEvent(new CustomEvent<string>(EVENTO_PERGUNTAR, { detail: pergunta }));
      }}
    >
      {children}
    </button>
  );
}

export function MesaDeLeituras({
  slug,
  cor,
  tx,
  tm,
  inicial,
  tag,
  sugestoes = [],
}: {
  slug: string;
  cor: string;
  tx: TextosDaArea;
  tm: TextosDaMesa;
  inicial: MesaInicial;
  /** A tag de idioma das datas (`pt-BR`, `es`…). */
  tag: string;
  /** Perguntas prontas no tema do foco da pessoa (entrada com 3 perguntas): um toque preenche. */
  sugestoes?: readonly string[];
}) {
  const [etapa, setEtapa] = React.useState<Etapa>({ tipo: "inicio" });
  const [pergunta, setPergunta] = React.useState(() => perguntaPendente ?? "");
  // A pendente vale uma vez: lida no primeiro desenho, apagada depois (no efeito, não no desenho, que pode repetir).
  React.useEffect(() => {
    perguntaPendente = null;
    const chegou = (e: Event) => {
      perguntaPendente = null;
      const q = (e as CustomEvent<string>).detail;
      if (q) setPergunta(q.slice(0, 400));
    };
    window.addEventListener(EVENTO_PERGUNTAR, chegou);
    return () => window.removeEventListener(EVENTO_PERGUNTAR, chegou);
  }, []);
  const [enviando, setEnviando] = React.useState(false);
  const [gratis, setGratis] = React.useState(inicial.gratisDaSemana);
  const [erro, setErro] = React.useState<string | null>(null);
  const [copiado, setCopiado] = React.useState(false);
  const [leituras, setLeituras] = React.useState(inicial.leituras);
  const [aberta, setAberta] = React.useState<string | null>(null);
  const saldo = useSaldo(inicial.saldo ?? 0);
  const comCreditos = inicial.saldo !== null;
  const base = `/api/v1/area/publica/${slug}/leituras`;
  const modalidade = (id: string) => inicial.modalidades.find((m) => m.id === id);

  // Pix: pergunta se já pagou a cada 3 s; pagou, embaralha.
  React.useEffect(() => {
    if (etapa.tipo !== "pix") return;
    const id = etapa.leituraId;
    const t = window.setInterval(async () => {
      const res = await fetch(`${base}/${id}`, { credentials: "same-origin" }).catch(() => null);
      const j = (await res?.json().catch(() => null)) as { data?: { paga: boolean } } | null;
      if (j?.data?.paga) {
        window.clearInterval(t);
        const m = leituras.find((l) => l.id === id)?.modalidade ?? (etapa as { modalidade?: string }).modalidade ?? "tarot";
        setEtapa({ tipo: "respirando", leituraId: id, modalidade: m });
      }
    }, 3000);
    return () => window.clearInterval(t);
  }, [etapa, base, leituras]);

  // O RITUAL antes das cartas (o modelo Headspace): uma respiração inteira — 4 s inspirando, 4 s soltando — com a
  // pergunta na cabeça. O mesmo texto vale mais depois de um momento de pausa. Dá para pular.
  React.useEffect(() => {
    if (etapa.tipo !== "respirando") return;
    const t = window.setTimeout(() => setEtapa({ tipo: "embaralhando", leituraId: etapa.leituraId, modalidade: etapa.modalidade }), 8000);
    return () => window.clearTimeout(t);
  }, [etapa]);

  // Embaralhar dura um pouco e abre a mesa.
  React.useEffect(() => {
    if (etapa.tipo !== "embaralhando") return;
    const t = window.setTimeout(() => setEtapa({ tipo: "escolhendo", leituraId: etapa.leituraId, modalidade: etapa.modalidade, escolhidas: [] }), 2600);
    return () => window.clearTimeout(t);
  }, [etapa]);

  const pedir = async (forma: "pix" | "cartao" | "creditos" | "gratis", mod: string) => {
    setEnviando(true);
    setErro(null);
    const r = await postarJson<{
      leitura_id: string;
      paga?: boolean;
      saldo?: number;
      cobranca?: { forma: string; copiaECola?: string; qrPng?: string | null; url?: string };
    }>(
      base,
      { modalidade: mod, pergunta, forma },
      tx,
    );
    setEnviando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    if (r.data.cobranca?.url) {
      window.location.href = r.data.cobranca.url;
      return;
    }
    setLeituras((ls) => [{ id: r.data.leitura_id, modalidade: mod, pergunta, quando: new Date().toISOString(), revelada: false, cartas: [], leitura: null }, ...ls.filter((l) => l.id !== r.data.leitura_id)]);
    if (r.data.paga) {
      if (forma === "gratis") setGratis(false);
      // Pago com créditos (ou a pergunta grátis da semana): direto para o embaralhar.
      if (typeof r.data.saldo === "number") anunciarSaldo(r.data.saldo);
      setEtapa({ tipo: "respirando", leituraId: r.data.leitura_id, modalidade: mod });
      return;
    }
    setEtapa({ tipo: "pix", leituraId: r.data.leitura_id, copiaECola: r.data.cobranca?.copiaECola ?? "", qrPng: r.data.cobranca?.qrPng ?? null });
  };

  const revelar = async (leituraId: string, mod: string, escolhidas: number[]) => {
    setEtapa({ tipo: "revelando", leituraId, modalidade: mod, escolhidas });
    setErro(null);
    const r = await postarJson<{ cartas: CartaNaMesa[]; leitura: LeituraNaMesa["leitura"] }>(`${base}/${leituraId}/revelar`, { posicoes: escolhidas }, tx);
    if (!r.ok) {
      setErro(r.mensagem);
      setEtapa({ tipo: "escolhendo", leituraId, modalidade: mod, escolhidas });
      return;
    }
    const anterior = leituras.find((l) => l.id === leituraId);
    const pronta: LeituraNaMesa = {
      id: leituraId,
      modalidade: mod,
      pergunta: anterior?.pergunta ?? pergunta,
      quando: anterior?.quando ?? new Date().toISOString(),
      revelada: true,
      cartas: r.data.cartas,
      leitura: r.data.leitura,
    };
    setLeituras((ls) => [pronta, ...ls.filter((l) => l.id !== leituraId)]);
    setEtapa({ tipo: "leitura", leitura: pronta });
    window.dispatchEvent(new Event(EVENTO_DE_VALOR));
  };

  const topo = (
    <div className="relative">
      <p className={SOBRETITULO_NOTURNO}>{tm.titulo}</p>
      <p className="mt-1 text-xs text-[#b9cbb9]">{tm.automatica}</p>
    </div>
  );

  let conteudo: React.ReactNode;
  if (etapa.tipo === "pergunta") {
    const m = modalidade(etapa.modalidade);
    conteudo = (
      <div className="mesa-entra space-y-4">
        <h3 className={`${SERIF} text-[26px] leading-tight`}>{m?.nome}</h3>
        <label className="block">
          <span className="text-sm font-semibold text-[#efe3c4]">{tm.suaPergunta}</span>
          <textarea
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value.slice(0, 400))}
            rows={3}
            className={`${CAMPO} mt-2 resize-none`}
            data-testid="mesa-pergunta"
          />
        </label>
        {sugestoes.length > 0 && pergunta.trim() === "" ? (
          <div className="flex flex-wrap gap-2" data-testid="mesa-sugestoes">
            {sugestoes.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setPergunta(q)}
                className="rounded-full border border-[#e7d9b8]/40 bg-white/[0.05] px-3 py-1.5 text-left text-[13px] text-[#efe3c4] transition hover:bg-white/10"
              >
                {q}
              </button>
            ))}
          </div>
        ) : null}
        <p className="text-xs leading-relaxed text-[#b9cbb9]">{tm.dicaDaPergunta}</p>
        {/* O QUE ELA RECEBE antes do preço (o modelo Airbnb): o valor vem antes de pedir o pagamento. */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4" data-testid="mesa-o-que-recebe">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e7d9b8]">{tm.recebeTitulo}</p>
          <ul className="mt-2 space-y-1.5 text-[14px] leading-snug text-[#f6f0e4]">
            {[tm.recebeCartas, tm.recebeLeitura, ...(inicial.narrar ? [tm.recebeVoz] : []), tm.recebeGuardada].map((item) => (
              <li key={item} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-[#e7d9b8]" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        {gratis ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={enviando || pergunta.trim().length < 3}
              onClick={() => void pedir("gratis", etapa.modalidade)}
              className={`${BOTAO} w-full`}
              style={{ background: "#e7d9b8", color: "#0f231e" }}
              data-testid="mesa-usar-gratis"
            >
              <Gift className="size-4" aria-hidden />
              {tm.gratisUsar}
            </button>
            <p className="text-center text-xs text-[#b9cbb9]">{tm.gratisOu}</p>
          </div>
        ) : null}
        <p className="text-sm text-[#efe3c4]">{m?.primeira ? `${tm.primeiraPor} ${m.preco}` : `${tm.leituraPor} ${m?.preco}`}</p>
        {comCreditos && m ? (
          <div className="space-y-2">
            {saldo >= m.creditos ? (
              <button
                type="button"
                disabled={enviando || pergunta.trim().length < 3}
                onClick={() => void pedir("creditos", etapa.modalidade)}
                className={`${BOTAO} w-full`}
                style={LACRE}
                data-testid="mesa-usar-creditos"
              >
                <WalletCards className="size-4" aria-hidden />
                {tm.usarCreditos} {m.creditos} {tm.creditos}
              </button>
            ) : (
              <a href="#carteira" className={`${BOTAO} w-full`} style={LACRE} data-testid="mesa-comprar-creditos">
                <WalletCards className="size-4" aria-hidden />
                {tm.comprarCreditos}
              </a>
            )}
            <p className="text-center text-xs text-[#b9cbb9]">
              {tm.seusCreditos}: {saldo} · {tm.ouPagueSoEsta}
            </p>
          </div>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={enviando || pergunta.trim().length < 3}
            onClick={() => void pedir("pix", etapa.modalidade)}
            className={
              comCreditos
                ? "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#e7d9b8]/60 px-6 text-[15px] font-semibold text-[#efe3c4] transition hover:bg-white/5 disabled:opacity-45 sm:flex-1"
                : `${BOTAO} w-full sm:flex-1`
            }
            style={comCreditos ? undefined : LACRE}
            data-testid="mesa-pagar-pix"
          >
            <QrCode className="size-4" aria-hidden />
            {tm.pagarComPix}
          </button>
          <button
            type="button"
            disabled={enviando || pergunta.trim().length < 3}
            onClick={() => void pedir("cartao", etapa.modalidade)}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#e7d9b8]/60 px-6 text-[15px] font-semibold text-[#efe3c4] transition hover:bg-white/5 disabled:opacity-45 sm:flex-1"
          >
            <CreditCard className="size-4" aria-hidden />
            {tm.pagarComCartao}
          </button>
        </div>
        <button type="button" onClick={() => setEtapa({ tipo: "inicio" })} className="text-sm text-[#b9cbb9] underline underline-offset-4">
          {tm.voltar}
        </button>
      </div>
    );
  } else if (etapa.tipo === "pix") {
    conteudo = (
      <div className="mesa-entra space-y-3 rounded-2xl bg-[#134238] p-4 text-[#f6f0e4]" data-testid="mesa-pix">
        {etapa.qrPng ? (
          // eslint-disable-next-line @next/next/no-img-element -- QR hospedado pela Stripe
          <img src={etapa.qrPng} alt="QR Pix" className="mx-auto size-44" />
        ) : null}
        <p className="break-all rounded-xl bg-white/[0.06] p-3 font-mono text-xs leading-relaxed">{etapa.copiaECola}</p>
        <button type="button" onClick={async () => setCopiado(await copyToClipboard(etapa.copiaECola))} className={`${BOTAO} w-full`} style={{ background: cor, color: "#0f231e" }}>
          {copiado ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copiado ? tm.codigoCopiado : tm.copiarCodigo}
        </button>
        <p className="flex items-center justify-center gap-1 text-sm text-[#c4d3c5]">
          {tm.esperandoPagamento}
          <span className="mesa-ponto">•</span>
          <span className="mesa-ponto [animation-delay:.2s]">•</span>
          <span className="mesa-ponto [animation-delay:.4s]">•</span>
        </p>
      </div>
    );
  } else if (etapa.tipo === "respirando") {
    // A leitura recém-paga ainda não está na lista: a pergunta é a que ela acabou de escrever.
    const naMente = leituras.find((l) => l.id === etapa.leituraId)?.pergunta || pergunta.trim() || null;
    conteudo = (
      <div className="flex flex-col items-center gap-5 py-6 text-center" aria-live="polite" data-testid="area-mesa-respirando">
        <div className="relative flex size-40 items-center justify-center">
          <span className="mesa-respira absolute inset-0 rounded-full" style={{ background: "radial-gradient(circle, rgba(240,220,168,.55) 0%, rgba(231,217,184,.18) 55%, transparent 72%)" }} />
          <span className="relative text-3xl text-[#efe3c4]" aria-hidden>
            ✦
          </span>
        </div>
        <p className={`${SERIF} text-[22px] leading-snug`}>{tm.respire}</p>
        {naMente ? <p className="max-w-xs text-[15px] italic text-[#d9e2d6]">“{naMente}”</p> : null}
        <p className="max-w-xs text-sm text-[#b9cbb9]">{tm.respireDica}</p>
        <button
          type="button"
          onClick={() => setEtapa({ tipo: "embaralhando", leituraId: etapa.leituraId, modalidade: etapa.modalidade })}
          className="text-sm font-semibold text-[#efe3c4] underline underline-offset-4"
          data-testid="area-mesa-pular-ritual"
        >
          {tm.pularRitual}
        </button>
      </div>
    );
  } else if (etapa.tipo === "embaralhando") {
    conteudo = (
      <div className="flex flex-col items-center gap-5 py-6" aria-live="polite">
        <div className="relative h-36 w-24">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="mesa-embaralha absolute inset-0" style={{ animationDelay: `${i * 0.11}s`, transform: `rotate(${(i - 2) * 4}deg)` }}>
              <Verso />
            </span>
          ))}
        </div>
        <p className={`${SERIF} text-[20px]`}>{tm.embaralhando}</p>
      </div>
    );
  } else if (etapa.tipo === "escolhendo" || etapa.tipo === "revelando") {
    const total = modalidade(etapa.modalidade)?.cartasNaMesa ?? 22;
    const escolhidas = etapa.escolhidas;
    const tocar = (i: number) => {
      if (etapa.tipo !== "escolhendo") return;
      const ja = escolhidas.indexOf(i);
      const novas = ja >= 0 ? escolhidas.filter((x) => x !== i) : escolhidas.length < 3 ? [...escolhidas, i] : escolhidas;
      setEtapa({ ...etapa, escolhidas: novas });
    };
    conteudo = (
      <div className="mesa-entra space-y-4">
        <p className={`${SERIF} text-[20px] leading-snug`}>{tm.escolhaTres}</p>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9" data-testid="mesa-cartas">
          {Array.from({ length: total }, (_, i) => {
            const ordem = escolhidas.indexOf(i);
            return (
              <button
                key={i}
                type="button"
                onClick={() => tocar(i)}
                disabled={etapa.tipo === "revelando"}
                className={`aspect-[2/3] transition duration-500 ${ordem >= 0 ? "-translate-y-1.5" : etapa.tipo === "revelando" ? "opacity-25" : "hover:-translate-y-0.5"}`}
                aria-pressed={ordem >= 0}
                aria-label={`${i + 1}`}
              >
                <Verso ativa={ordem >= 0} numero={ordem >= 0 ? ordem + 1 : undefined} />
              </button>
            );
          })}
        </div>
        {etapa.tipo === "revelando" ? (
          // A leitura está sendo escrita (5 a 25 s): os passos no lugar do botão, em vez de uma tela parada.
          <CartaoDeProgresso
            passos={PASSOS_DA_LEITURA_MS.map((aPartirDeMs, i) => ({ texto: tm.passosDaLeitura[i]!, aPartirDeMs }))}
            demorando={tm.leituraDemorando}
            testid="mesa-progresso"
          />
        ) : (
          <>
            <p className="text-sm text-[#efe3c4]">
              {escolhidas.length}/3 {tm.escolhidas}
            </p>
            <button
              type="button"
              disabled={escolhidas.length !== 3}
              onClick={() => void revelar(etapa.leituraId, etapa.modalidade, escolhidas)}
              className={`${BOTAO} w-full`}
              style={{ background: "#e7d9b8", color: "#0f231e" }}
              data-testid="mesa-revelar"
            >
              <Sparkles className="size-4" aria-hidden />
              {tm.revelar}
            </button>
          </>
        )}
      </div>
    );
  } else if (etapa.tipo === "leitura") {
    const l = etapa.leitura;
    conteudo = (
      <div className="space-y-5 rounded-2xl bg-[#134238] p-4 text-[#f6f0e4]">
        <LeituraNoChat l={l} tm={tm} animar vozUrl={inicial.narrar ? `${base}/${l.id}/voz` : null} />
        {!l.leitura ? (
          <div className="space-y-2">
            <p className={TEXTO_SUAVE}>{tm.preparando}</p>
            <button type="button" onClick={() => void revelar(l.id, l.modalidade, [0, 1, 2])} className={`${BOTAO_CONTORNO}`} style={{ borderColor: cor, color: cor }}>
              {tm.tentarDeNovo}
            </button>
          </div>
        ) : null}
        <div className="space-y-3 border-t border-white/10 pt-4">
          {/* Continuar a conversa é no chat da própria área — nada leva para fora do app. */}
          <div>
            <p className={TEXTO_SUAVE}>{tm.ciganaDeVerdade}</p>
            <BotaoIrParaAba
              aba="conversa"
              className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13px] font-medium transition hover:bg-white/5"
              style={{ borderColor: cor, color: cor }}
            >
              <MessageCircle className="size-4" aria-hidden />
              {tm.falarComCigana}
            </BotaoIrParaAba>
          </div>
          <button type="button" onClick={() => setEtapa({ tipo: "inicio" })} className="text-sm text-[#c4d3c5] underline underline-offset-4">
            {tm.voltarAMesa}
          </button>
        </div>
      </div>
    );
  } else {
    // Paga e ainda não revelada (quem pagou com cartão e voltou, ou fechou a tela no meio do ritual).
    const esperando = leituras.filter((l) => !l.revelada && inicial.leituras.some((i) => i.id === l.id));
    conteudo = (
      <div className="space-y-4">
        {esperando.map((l) => (
          <div key={l.id} className="mesa-entra rounded-2xl border border-[#e7d9b8]/50 bg-white/5 p-4">
            <p className="text-sm font-semibold text-[#efe3c4]">{tm.esperandoVoce}</p>
            <p className="mt-1 text-sm text-[#d9e2d6]">“{l.pergunta}”</p>
            <button
              type="button"
              onClick={() => setEtapa({ tipo: "respirando", leituraId: l.id, modalidade: l.modalidade })}
              className={`${BOTAO} mt-3`}
              style={{ background: "#e7d9b8", color: "#0f231e" }}
            >
              {tm.abrirAMesa}
            </button>
          </div>
        ))}
        {gratis && inicial.restamHoje > 0 ? (
          <div className="flex gap-3 rounded-2xl border border-[#e7d9b8]/60 bg-[#e7d9b8]/10 p-4" data-testid="mesa-gratis-selo">
            <Gift className="mt-0.5 size-5 shrink-0 text-[#e7d9b8]" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-[#f1e7d0]">{tm.gratisSelo}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#d9e2d6]">{tm.gratisExplica}</p>
            </div>
          </div>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {inicial.modalidades.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={inicial.restamHoje === 0}
              onClick={() => {
                setPergunta("");
                setErro(null);
                setEtapa({ tipo: "pergunta", modalidade: m.id });
              }}
              className="group rounded-2xl border border-[#e7d9b8]/40 bg-white/[0.04] p-4 text-left transition hover:border-[#e7d9b8] hover:bg-white/[0.08] disabled:opacity-50"
              data-testid={`mesa-modalidade-${m.id}`}
            >
              <span className="flex items-center gap-3">
                <span className="grid h-14 w-10 place-items-center">
                  <Verso />
                </span>
                <span>
                  <span className={`${SERIF} block text-[20px] leading-tight text-[#f6f0e4]`}>{m.nome}</span>
                  <span className="mt-0.5 block text-sm text-[#e7d9b8]">{m.primeira ? `${tm.primeiraPor} ${m.preco}` : `${tm.leituraPor} ${m.preco}`}</span>
                  {comCreditos ? (
                    <span className="block text-xs text-[#b9cbb9]">
                      {m.creditos} {tm.creditos}
                    </span>
                  ) : null}
                </span>
              </span>
            </button>
          ))}
        </div>
        <p className="text-xs text-[#b9cbb9]">{inicial.restamHoje === 0 ? tm.limiteDoDia : `${tm.restamHoje} ${inicial.restamHoje}`}</p>
      </div>
    );
  }

  const reveladas = leituras.filter((l) => l.revelada);
  return (
    <>
      <style>{ANIMACOES}</style>
      <section className={CARTAO_NOTURNO} data-testid="area-mesa">
        {topo}
        <div className="relative mt-4">{conteudo}</div>
        {erro ? (
          <p role="alert" className="mt-3 text-sm text-[#f3b2a4]">
            {erro}
          </p>
        ) : null}
      </section>
      {reveladas.length > 0 && etapa.tipo === "inicio" ? (
        <section className={CARTAO} data-testid="area-minhas-leituras">
          <p className={SOBRETITULO}>{tm.minhasLeituras}</p>
          <ul className="mt-3 divide-y divide-white/10">
            {reveladas.map((l) => (
              <li key={l.id} className="py-3">
                <button type="button" onClick={() => setAberta(aberta === l.id ? null : l.id)} className="w-full text-left">
                  <span className="block truncate font-semibold">“{l.pergunta}”</span>
                  <span className={DETALHE}>
                    {modalidade(l.modalidade)?.nome} · {new Intl.DateTimeFormat(tag, { day: "2-digit", month: "2-digit" }).format(new Date(l.quando))}
                  </span>
                </button>
                {aberta === l.id ? (
                  <div className="mt-3">
                    <LeituraNoChat l={l} tm={tm} animar={false} vozUrl={inicial.narrar ? `${base}/${l.id}/voz` : null} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
