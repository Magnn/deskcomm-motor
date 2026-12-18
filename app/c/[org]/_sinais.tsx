"use client";

/**
 * SINAIS DELE na aba Hoje (migration 0990): ela marca num toque o que a outra pessoa fez, e o termômetro dos sinais
 * muda na hora. O termômetro é regra (`lib/area-do-cliente/sinais.ts`), sem IA: lê só o que ela registrou.
 */
import * as React from "react";

import { Loader2, TrendingDown, TrendingUp, Minus } from "lucide-react";

import { SINAL, TIPOS_DE_SINAL, type FaixaDoTermometro, type SinalRegistrado, type Termometro, type TipoDeSinal } from "@/lib/area-do-cliente/sinais";

import { postarJson } from "./_circulo";
import { type TextosDaArea } from "./_client";
import { CARTAO, DETALHE, SERIF, SOBRETITULO } from "./_tema";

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
  /** O rótulo de cada sinal, já traduzido. */
  rotulos: Record<TipoDeSinal, string>;
}

interface Dados {
  sinais: Array<SinalRegistrado & { dias: number }>;
  termometro: Termometro;
}

const COR_DA_FAIXA: Record<FaixaDoTermometro, string> = { frio: "#7aa7ff", morno: "#c9b36b", aquecendo: "#f0a35e", quente: "#ff6b8b" };

export function SinaisDele({ slug, cor, tx, ts }: { slug: string; cor: string; tx: TextosDaArea; ts: TextosDosSinais }) {
  const [dados, setDados] = React.useState<Dados | null>(null);
  const [enviando, setEnviando] = React.useState<TipoDeSinal | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);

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
    if (r.ok) setDados(r.data);
    else setErro(r.mensagem);
  };

  const t = dados?.termometro;
  const quando = (dias: number) => (dias <= 0 ? ts.hoje : dias === 1 ? ts.ontem : ts.haDias.replace("{n}", String(dias)));

  return (
    <section className={CARTAO} data-testid="area-sinais">
      <p className={SOBRETITULO}>{ts.sobretitulo}</p>
      <p className={`${SERIF} mt-1 text-[18px] leading-snug text-[#efe7f7]`}>{ts.pergunta}</p>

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
        {TIPOS_DE_SINAL.map((tipo) => (
          <button
            key={tipo}
            type="button"
            onClick={() => void registrar(tipo)}
            disabled={enviando !== null}
            className="flex min-h-11 items-center gap-2 rounded-2xl bg-white/5 px-3 py-2 text-left text-[14px] leading-tight text-[#efe7f7] ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-60"
            data-testid={`area-sinal-${tipo}`}
          >
            {enviando === tipo ? <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin" style={{ color: cor }} /> : <span aria-hidden>{SINAL[tipo].emoji}</span>}
            <span>{ts.rotulos[tipo]}</span>
          </button>
        ))}
      </div>
      {erro ? <p className={`mt-2 ${DETALHE}`}>{erro}</p> : null}

      {dados && dados.sinais.length > 0 ? (
        <div className="mt-4">
          <p className={`${DETALHE} font-semibold uppercase tracking-wide`}>{ts.ultimos}</p>
          <ul className="mt-1 space-y-1">
            {dados.sinais.slice(0, 5).map((s, i) => (
              <li key={`${s.em}-${i}`} className="flex justify-between text-[14px] text-[#d9cfe6]">
                <span>
                  <span aria-hidden>{SINAL[s.tipo].emoji} </span>
                  {ts.rotulos[s.tipo]}
                </span>
                <span className="text-[#a99fbc]">{quando(s.dias)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className={`mt-3 text-[12px] leading-snug text-[#a99fbc]`}>{ts.aviso}</p>
    </section>
  );
}
