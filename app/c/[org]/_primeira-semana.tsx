"use client";
/**
 * A PRIMEIRA SEMANA no Hoje (`lib/area-do-cliente/primeira-semana.ts`): o passo do dia, o porquê em uma frase na voz da
 * guia, e um botão que leva aonde o passo se faz — um bloco do próprio Hoje (abre o "Mais para hoje" se ele estiver lá
 * dentro) ou outra aba. Feito o passo, a tela diz o que abre amanhã: a razão de voltar, às claras.
 */
import * as React from "react";

import { Check } from "@/components/area/icones";

import type { AbaDaArea } from "@/lib/area-do-cliente/abas";
import { EVENTO_PEDIR_AVISO } from "@/lib/area-do-cliente/avisos";
import type { PassoDaSemana, PrimeiraSemana } from "@/lib/area-do-cliente/primeira-semana";

import { BotaoIrParaAba } from "./_abas";
import { CARTAO, SERIF, SOBRETITULO, TEXTO_SUAVE } from "./_tema";

export interface TextosDaPrimeiraSemana {
  /** "Sua primeira semana · Dia {n} de {total}" */
  sobretitulo: string;
  feito: string;
  /** "Você entrou": o passo que já vem marcado no Hoje redesenhado. */
  entrou: string;
  /** "Amanhã: {passo}" */
  amanha: string;
  fazerAgora: string;
  completaTitulo: string;
  completaTexto: string;
  verMemoria: string;
  passos: Record<PassoDaSemana, { titulo: string; porque: string }>;
}

/** Onde cada passo se faz: um bloco do Hoje (pelo `data-testid` que ele já tem) ou outra aba. */
const BLOCO: Partial<Record<PassoDaSemana, string>> = { carta: "area-ritual", diario: "area-ritual", sinais: "area-sinais", vela: "area-vela", aviso: "aviso-convite" };
const ABA: Partial<Record<PassoDaSemana, AbaDaArea>> = { mesa: "explorar", conversa: "conversa" };

function irAoBloco(testId: string) {
  const el = document.querySelector(`[data-testid="${testId}"]`);
  if (!el) return;
  const dentro = el.closest("details");
  if (dentro) dentro.open = true;
  el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
}

const BOTAO_DO_PASSO = "mt-4 inline-flex h-12 items-center justify-center rounded-full bg-[#e7d9b8] px-6 text-[16px] font-semibold text-[#0f231e] transition active:scale-[0.98]";

export function PrimeiraSemanaNaArea({
  s,
  guia,
  tx,
  entradaMarcada = false,
}: {
  s: PrimeiraSemana;
  guia: string;
  tx: TextosDaPrimeiraSemana;
  /**
   * Hoje redesenhado: a barra começa com "Você entrou" já preenchido. Com dois carimbos dados num cartão de fidelidade,
   * 34% completaram contra 19% (Nunes e Drèze, 2006). Entrar é verdade, não carimbo de graça.
   */
  entradaMarcada?: boolean;
}) {
  const g = (x: string) => x.replaceAll("{guia}", guia);
  const hoje = tx.passos[s.deHoje.passo];
  const aba = ABA[s.deHoje.passo];
  const bloco = BLOCO[s.deHoje.passo];

  const fazer = () => {
    // O convite do aviso pode estar escondido ("Agora não") ou ainda não ter aparecido: o pedido dela o traz de volta.
    if (s.deHoje.passo === "aviso") window.dispatchEvent(new Event(EVENTO_PEDIR_AVISO));
    if (bloco) window.setTimeout(() => irAoBloco(bloco), 60);
  };

  return (
    <section className={CARTAO} data-testid="area-primeira-semana">
      <p className={SOBRETITULO}>{tx.sobretitulo.replace("{n}", String(s.dia)).replace("{total}", String(s.total))}</p>
      {entradaMarcada ? (
        <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#8fd6a8]" data-testid="area-primeira-semana-entrou">
          <Check className="size-3.5" aria-hidden />
          {tx.entrou}
        </p>
      ) : null}
      <ol className="mt-3 flex gap-1.5" aria-hidden>
        {entradaMarcada ? <li className="h-1.5 flex-1 rounded-full bg-[#e7d9b8]" /> : null}
        {s.passos.map((x, i) => (
          <li key={x.passo} className={`h-1.5 flex-1 rounded-full ${x.feito ? "bg-[#e7d9b8]" : i === s.dia - 1 ? "bg-[#e7d9b8]/40" : "bg-white/10"}`} />
        ))}
      </ol>
      {s.completa ? (
        <>
          <h2 className={`${SERIF} mt-4 text-[22px] leading-snug`}>{tx.completaTitulo}</h2>
          <p className={`mt-2 ${TEXTO_SUAVE}`}>{g(tx.completaTexto)}</p>
          <BotaoIrParaAba aba="trabalho" className={BOTAO_DO_PASSO}>
            {tx.verMemoria}
          </BotaoIrParaAba>
        </>
      ) : (
        <>
          <h2 className={`${SERIF} mt-4 text-[22px] leading-snug`}>{g(hoje.titulo)}</h2>
          <p className={`mt-2 ${TEXTO_SUAVE}`}>{g(hoje.porque)}</p>
          {s.deHoje.feito ? (
            <p className="mt-4 text-[15px] text-[#c4d3c5]" data-testid="area-primeira-semana-feito">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#8fd6a8]">
                <Check className="size-4" aria-hidden />
                {tx.feito}
              </span>
              {s.amanha ? ` · ${tx.amanha.replace("{passo}", g(tx.passos[s.amanha].titulo))}` : null}
            </p>
          ) : aba ? (
            <BotaoIrParaAba aba={aba} className={BOTAO_DO_PASSO}>
              {tx.fazerAgora}
            </BotaoIrParaAba>
          ) : (
            <button type="button" onClick={fazer} className={BOTAO_DO_PASSO} data-testid="area-primeira-semana-fazer">
              {tx.fazerAgora}
            </button>
          )}
        </>
      )}
    </section>
  );
}
