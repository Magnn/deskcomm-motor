"use client";

/**
 * SINAIS DELE na aba Hoje (migration 0990): ela marca num toque o que a outra pessoa fez, e o termômetro dos sinais
 * muda na hora. O termômetro é regra (`lib/area-do-cliente/sinais.ts`), sem IA: lê só o que ela registrou.
 *
 * Depois do toque, a pergunta sobre ELA (0992): como ficou com aquilo. A resposta da tela é sobre o cuidado dela, nunca
 * sobre o que ele sente, e a porta para conversar com a guia fica ali.
 */
import * as React from "react";

import {
  Heart,
  IconeAnsiedade,
  IconeApareceu,
  IconeBloqueou,
  IconeDesbloqueou,
  IconeEsperanca,
  IconeLigou,
  IconeMensagem,
  IconeOutraPessoa,
  IconePaz,
  IconePerguntou,
  IconeRaiva,
  IconeRapido,
  IconeSemEntender,
  IconeSumiu,
  IconeTristeza,
  IconeVisualizou,
  Loader2,
  Minus,
  MoonStar,
  TrendingDown,
  TrendingUp,
  type IconeDaArea,
} from "@/components/area/icones";

import {
  SENTIMENTOS,
  TIPOS_DE_SINAL,
  type FaixaDoTermometro,
  type Sentimento,
  type SinalRegistrado,
  type Termometro,
  type TipoDeSinal,
} from "@/lib/area-do-cliente/sinais";
import { SINAIS_A_VISTA } from "@/lib/area-do-cliente/hoje-redesenhado";

import { BotaoIrParaAba } from "./_abas";

import { postarJson } from "./_circulo";
import { type TextosDaArea } from "./_client";
import { CARTAO, DETALHE, SERIF, SOBRETITULO } from "./_tema";

/** O desenho de cada sinal e de cada sentimento, na família de ícones da área (o emoji de `SINAL` em `lib/area-do-cliente/sinais.ts` fica para texto). */
const ICONE_DO_SINAL: Record<TipoDeSinal, IconeDaArea> = {
  mandou_mensagem: IconeMensagem,
  respondeu_rapido: IconeRapido,
  ligou: IconeLigou,
  reagiu_ou_curtiu: Heart,
  apareceu: IconeApareceu,
  perguntou_de_mim: IconePerguntou,
  desbloqueou: IconeDesbloqueou,
  sonhei: MoonStar,
  visualizou_sem_responder: IconeVisualizou,
  sumiu: IconeSumiu,
  vi_com_outra: IconeOutraPessoa,
  bloqueou: IconeBloqueou,
};
const ICONE_DO_SENTIMENTO: Record<Sentimento, IconeDaArea> = {
  em_paz: IconePaz,
  com_esperanca: IconeEsperanca,
  com_ansiedade: IconeAnsiedade,
  com_tristeza: IconeTristeza,
  com_raiva: IconeRaiva,
  sem_entender: IconeSemEntender,
};

function IconeDoSinal({ tipo, cor }: { tipo: TipoDeSinal; cor: string }) {
  const I = ICONE_DO_SINAL[tipo];
  return <I aria-hidden className="h-[18px] w-[18px] shrink-0" style={{ color: cor }} />;
}
function IconeDoSentimento({ s, cor }: { s: Sentimento; cor: string }) {
  const I = ICONE_DO_SENTIMENTO[s];
  return <I aria-hidden className="h-[18px] w-[18px] shrink-0" style={{ color: cor }} />;
}

export interface TextosDosSinais {
  sobretitulo: string;
  pergunta: string;
  termometro: string;
  faixa: Record<FaixaDoTermometro, string>;
  subindo: string;
  caindo: string;
  estavel: string;
  semSinais: string;
  ultimos: string;
  hoje: string;
  ontem: string;
  /** "há {n} dias" */
  haDias: string;
  aviso: string;
  /** "Outro sinal": abre os sinais que não estão à vista (Hoje redesenhado). */
  outroSinal: string;
  /** O rótulo de cada sinal, já traduzido. */
  rotulos: Record<TipoDeSinal, string>;
  /** "E você, como ficou com isso?" */
  comoFicou: string;
  agoraNao: string;
  conversarSobre: string;
  /** O rótulo e a devolução de cada sentimento, já traduzidos. */
  sentimentos: Record<Sentimento, { rotulo: string; devolucao: string }>;
}

interface Dados {
  sinais: Array<SinalRegistrado & { dias: number }>;
  termometro: Termometro;
  /** Só na resposta do registro: o sinal que acabou de entrar, para ela dizer como ficou. */
  id?: string;
}

const COR_DA_FAIXA: Record<FaixaDoTermometro, string> = { frio: "#7aa7ff", morno: "#c9b36b", aquecendo: "#f0a35e", quente: "#ff6b8b" };

export function SinaisDele({
  slug,
  cor,
  tx,
  ts,
  ordem,
}: {
  slug: string;
  cor: string;
  tx: TextosDaArea;
  ts: TextosDosSinais;
  /** O Hoje redesenhado: os sinais em ordem de uso, os primeiros `SINAIS_A_VISTA` à vista e o resto em "outro sinal". */
  ordem?: readonly TipoDeSinal[];
}) {
  const [todos, setTodos] = React.useState(false);
  const aVista = ordem && !todos ? ordem.slice(0, SINAIS_A_VISTA) : (ordem ?? TIPOS_DE_SINAL);
  const escondidos = (ordem ?? TIPOS_DE_SINAL).length - aVista.length;
  const [dados, setDados] = React.useState<Dados | null>(null);
  const [enviando, setEnviando] = React.useState<TipoDeSinal | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  // O sinal que acabou de entrar (pergunta "como ficou?") e, depois da resposta, o sentimento escolhido (a devolução).
  const [aberto, setAberto] = React.useState<{ id: string; sentimento: Sentimento | null } | null>(null);
  const [salvandoSentimento, setSalvandoSentimento] = React.useState<Sentimento | null>(null);

  React.useEffect(() => {
    let vivo = true;
    void fetch(`/api/v1/area/publica/${slug}/sinais`, { credentials: "same-origin" })
      .then(async (r) => ((await r.json().catch(() => null)) as { data?: Dados } | null)?.data ?? null)
      .then((d) => {
        if (vivo && d) setDados(d);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [slug]);

  const registrar = async (tipo: TipoDeSinal) => {
    setEnviando(tipo);
    setErro(null);
    const r = await postarJson<Dados>(`/api/v1/area/publica/${slug}/sinais`, { tipo }, tx);
    setEnviando(null);
    if (r.ok) {
      setDados(r.data);
      setAberto(r.data.id ? { id: r.data.id, sentimento: null } : null);
    } else setErro(r.mensagem);
  };

  const sentir = async (sentimento: Sentimento) => {
    if (!aberto) return;
    setSalvandoSentimento(sentimento);
    setErro(null);
    const r = await postarJson<Dados>(`/api/v1/area/publica/${slug}/sinais`, { id: aberto.id, sentimento }, tx, "PATCH");
    setSalvandoSentimento(null);
    if (r.ok) {
      setDados(r.data);
      setAberto({ id: aberto.id, sentimento });
    } else setErro(r.mensagem);
  };

  const t = dados?.termometro;
  const quando = (dias: number) => (dias <= 0 ? ts.hoje : dias === 1 ? ts.ontem : ts.haDias.replace("{n}", String(dias)));

  return (
    <section className={CARTAO} data-testid="area-sinais">
      <p className={SOBRETITULO}>{ts.sobretitulo}</p>
      <p className={`${SERIF} mt-1 text-[18px] leading-snug text-[#f2eadb]`}>{ts.pergunta}</p>

      {t && t.sinais > 0 ? (
        <div className="mt-4" data-testid="area-sinais-termometro">
          <div className="flex items-baseline justify-between">
            <p className={`${DETALHE} font-semibold uppercase tracking-wide`}>{ts.termometro}</p>
            <p className="flex items-center gap-1 text-[15px] font-semibold" style={{ color: COR_DA_FAIXA[t.faixa] }}>
              {ts.faixa[t.faixa]}
              {t.tendencia === "subindo" ? <TrendingUp aria-label={ts.subindo} className="h-4 w-4" /> : t.tendencia === "caindo" ? <TrendingDown aria-label={ts.caindo} className="h-4 w-4" /> : <Minus aria-label={ts.estavel} className="h-4 w-4" />}
            </p>
          </div>
          <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-white/10" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={t.valor} aria-label={ts.termometro}>
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${t.valor}%`, background: `linear-gradient(90deg, #7aa7ff, ${COR_DA_FAIXA[t.faixa]})` }} />
          </div>
        </div>
      ) : dados ? (
        <p className={`mt-3 ${DETALHE}`}>{ts.semSinais}</p>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-2">
        {aVista.map((tipo) => (
          <button
            key={tipo}
            type="button"
            onClick={() => void registrar(tipo)}
            disabled={enviando !== null}
            className="flex min-h-11 items-center gap-2 rounded-2xl bg-white/5 px-3 py-2 text-left text-[14px] leading-tight text-[#f2eadb] ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-60"
            data-testid={`area-sinal-${tipo}`}
          >
            {enviando === tipo ? <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin" style={{ color: cor }} /> : <IconeDoSinal tipo={tipo} cor={cor} />}
            <span>{ts.rotulos[tipo]}</span>
          </button>
        ))}
        {escondidos > 0 ? (
          <button
            type="button"
            onClick={() => setTodos(true)}
            className="flex min-h-11 items-center justify-center rounded-2xl px-3 py-2 text-[14px] font-semibold text-[#e7d9b8] ring-1 ring-[#e7d9b8]/30 transition hover:bg-white/5"
            data-testid="area-sinal-outro"
          >
            {ts.outroSinal}
          </button>
        ) : null}
      </div>
      {erro ? <p className={`mt-2 ${DETALHE}`}>{erro}</p> : null}

      {aberto && !aberto.sentimento ? (
        <div className="mt-4 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-[#e7d9b8]/30" data-testid="area-sinais-como-ficou">
          <p className={`${SERIF} text-[17px] leading-snug text-[#f2eadb]`}>{ts.comoFicou}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {SENTIMENTOS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void sentir(s)}
                disabled={salvandoSentimento !== null}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/5 px-3.5 text-[14px] text-[#f2eadb] ring-1 ring-white/15 transition hover:bg-white/10 disabled:opacity-60"
                data-testid={`area-sentimento-${s}`}
              >
                {salvandoSentimento === s ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" style={{ color: cor }} /> : <IconeDoSentimento s={s} cor={cor} />}
                {ts.sentimentos[s].rotulo}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setAberto(null)} className={`mt-3 min-h-11 text-[13px] underline underline-offset-4 ${DETALHE}`}>
            {ts.agoraNao}
          </button>
        </div>
      ) : null}

      {aberto?.sentimento ? (
        <div className="mt-4 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-[#e7d9b8]/30" data-testid="area-sinais-devolucao" aria-live="polite">
          <p className={`${SERIF} text-[17px] leading-snug text-[#f2eadb]`}>
            <IconeDoSentimento s={aberto.sentimento} cor={cor} />{" "}
            {ts.sentimentos[aberto.sentimento].devolucao}
          </p>
          <BotaoIrParaAba
            aba="conversa"
            className="mt-3 inline-flex h-11 items-center rounded-full px-5 text-[15px] font-semibold"
            style={{ background: cor, color: "#0f231e" }}
          >
            {ts.conversarSobre}
          </BotaoIrParaAba>
        </div>
      ) : null}

      {dados && dados.sinais.length > 0 ? (
        <div className="mt-4">
          <p className={`${DETALHE} font-semibold uppercase tracking-wide`}>{ts.ultimos}</p>
          <ul className="mt-1 space-y-1">
            {dados.sinais.slice(0, 5).map((s, i) => (
              <li key={`${s.em}-${i}`} className="flex justify-between text-[14px] text-[#d9cba8]">
                <span>
                  <IconeDoSinal tipo={s.tipo} cor={cor} />{" "}
                  {ts.rotulos[s.tipo]}
                  {s.sentimento ? <span className="text-[#a9bfb0]"> · {ts.sentimentos[s.sentimento].rotulo.toLowerCase()}</span> : null}
                </span>
                <span className="text-[#a9bfb0]">{quando(s.dias)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className={`mt-3 text-[12px] leading-snug text-[#a9bfb0]`}>{ts.aviso}</p>
    </section>
  );
}
