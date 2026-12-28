"use client";

/**
 * O CARTÃO DE PROGRESSO de uma espera da área (a leitura sendo escrita, a imagem sendo lida).
 *
 * A espera é real e o servidor não conta em que parte está — medido em produção (dezembro/2026), a leitura da mesa
 * leva 4,8 s na mediana e 16 s no p90. Então os passos avançam pelo RELÓGIO, e duas regras os mantêm honestos:
 * o último passo nunca ganha o "feito" (fica em andamento até o resultado chegar, quando o cartão sai de cena), e não
 * há porcentagem — a barra é uma luz que corre, não um número inventado. Passada a espera longa, uma frase de calma.
 */
import * as React from "react";

import { Check } from "@/components/area/icones";

export interface PassoDoProgresso {
  texto: string;
  /** Quando o passo começa, em ms desde que o cartão apareceu. O primeiro começa em 0. */
  aPartirDeMs: number;
}

const ESTILO = `
@keyframes progresso-luz { from { transform: translateX(-100%) } to { transform: translateX(250%) } }
@keyframes progresso-entra { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
.progresso-luz { animation: progresso-luz 1.6s cubic-bezier(.45,.05,.55,.95) infinite }
.progresso-entra { animation: progresso-entra .35s cubic-bezier(.2,.8,.2,1) both }
@media (prefers-reduced-motion: reduce) { .progresso-luz, .progresso-entra { animation: none } }
`;

/** O índice do passo em andamento depois de `ms`. Pura (testada). */
export function passoEmAndamento(passos: readonly PassoDoProgresso[], ms: number): number {
  let atual = 0;
  passos.forEach((p, i) => {
    if (p.aPartirDeMs <= ms) atual = i;
  });
  return atual;
}

export function CartaoDeProgresso({
  passos,
  demorando,
  demorandoAposMs = 15_000,
  cor = "#e7d9b8",
  testid,
}: {
  passos: readonly PassoDoProgresso[];
  /** A frase de calma, quando a espera passa de `demorandoAposMs`. */
  demorando?: string;
  demorandoAposMs?: number;
  cor?: string;
  testid?: string;
}) {
  const [ms, setMs] = React.useState(0);
  // As marcas são lidas uma vez, na montagem: a tela de cima pode recriar a lista a cada render, e o relógio de uma
  // espera não pode voltar a zero por isso.
  const marcas = React.useRef([...passos.map((p) => p.aPartirDeMs), demorandoAposMs].filter((m) => m > 0));

  React.useEffect(() => {
    // Só acorda nos instantes em que algo muda na tela, não a cada quadro; cada relógio sabe a própria hora.
    const relogios = marcas.current.map((m) => window.setTimeout(() => setMs((antes) => Math.max(antes, m)), m));
    return () => relogios.forEach((r) => window.clearTimeout(r));
  }, []);

  const atual = passoEmAndamento(passos, ms);
  const lento = demorando && ms >= demorandoAposMs;

  return (
    <div className="progresso-entra overflow-hidden rounded-2xl border border-white/10 bg-[#0f231e]/80 p-4" data-testid={testid}>
      <style>{ESTILO}</style>
      <ol className="space-y-3">
        {passos.map((p, i) => {
          const feito = i < atual;
          const agora = i === atual;
          return (
            <li key={p.texto} className="flex items-center gap-3" aria-current={agora ? "step" : undefined} data-estado={feito ? "feito" : agora ? "agora" : "depois"}>
              <span className="relative flex size-6 shrink-0 items-center justify-center" aria-hidden>
                {feito ? (
                  <span className="progresso-entra flex size-6 items-center justify-center rounded-full" style={{ background: cor, color: "#0f231e" }}>
                    <Check className="size-3.5" />
                  </span>
                ) : agora ? (
                  <>
                    <span className="absolute inset-0 animate-ping rounded-full opacity-40 motion-reduce:animate-none" style={{ background: cor }} />
                    <span className="size-2.5 rounded-full" style={{ background: cor }} />
                  </>
                ) : (
                  <span className="size-2 rounded-full bg-white/20" />
                )}
              </span>
              <span
                className={`text-[15px] leading-snug transition-colors duration-300 ${
                  feito ? "text-[#c4d3c5]" : agora ? "font-medium text-[#f6f0e4]" : "text-[#9db5a6]/60"
                }`}
              >
                {p.texto}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="relative mt-4 h-[3px] overflow-hidden rounded-full bg-white/10" aria-hidden>
        <span className="progresso-luz absolute inset-y-0 left-0 w-2/5 rounded-full" style={{ background: `linear-gradient(90deg, transparent, ${cor}, transparent)` }} />
      </div>
      {lento ? <p className="progresso-entra mt-3 text-[13px] leading-relaxed text-[#b9cbb9]">{demorando}</p> : null}
      {/* Leitor de tela: só o passo em andamento, quando muda. */}
      <p className="sr-only" role="status" aria-live="polite">
        {lento ? demorando : passos[atual]?.texto}
      </p>
    </div>
  );
}
