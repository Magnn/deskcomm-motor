"use client";
/**
 * OS DIAS SEGUIDOS COM A CARTA (`lib/area-do-cliente/recompensas.ts`): sete marcas, a de hoje acesa quando ela revela.
 * Antes de revelar, a frase lembra o que está em jogo ("revele hoje para manter os seus N dias") — perder dói mais que
 * ganhar, e é isso que traz de volta. Atualiza na hora pelo evento da carta revelada, com o que a rota devolveu.
 */
import * as React from "react";

import { EVENTO_CARTA_REVELADA } from "@/lib/area-do-cliente/ritual";

export interface TextosDaSequencia {
  dias: string;
  manter: string;
  comecar: string;
  faltam: string;
  ganhou: string;
}

export interface SequenciaInicial {
  seguidos: number;
  hojeFeito: boolean;
}

export function SequenciaDaCarta({ inicial, presente, ts }: { inicial: SequenciaInicial; presente: number; ts: TextosDaSequencia }) {
  const [s, setS] = React.useState(inicial);
  const [ganhou, setGanhou] = React.useState(0);
  React.useEffect(() => {
    const aoRevelar = (e: Event) => {
      const d = (e as CustomEvent<{ seguidos?: number; premio?: number } | undefined>).detail;
      setS((atual) => ({ seguidos: d?.seguidos ?? (atual.hojeFeito ? atual.seguidos : atual.seguidos + 1), hojeFeito: true }));
      if (d?.premio) setGanhou(d.premio);
    };
    window.addEventListener(EVENTO_CARTA_REVELADA, aoRevelar);
    return () => window.removeEventListener(EVENTO_CARTA_REVELADA, aoRevelar);
  }, []);

  const n = s.seguidos;
  const naSemana = n === 0 ? 0 : ((n - 1) % 7) + 1;
  const frase = !s.hojeFeito
    ? n > 0
      ? ts.manter.replace("{n}", String(n))
      : ts.comecar
    : ts.dias.replace("{n}", String(n));
  const faltam = 7 - naSemana;
  return (
    <section className="flex flex-col items-center gap-2 text-center" data-testid="area-sequencia">
      <div className="flex gap-1.5" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <span
            key={i}
            className={`size-2.5 rounded-full ${i < naSemana ? "bg-[#e7d9b8] shadow-[0_0_8px_rgba(231,217,184,0.7)]" : "bg-white/15"}`}
          />
        ))}
      </div>
      <p className="text-[13px] text-[#d9e2d6]">
        {frase}
        {presente > 0 && s.hojeFeito && faltam > 0 && faltam < 7 ? ` · ${ts.faltam.replace("{n}", String(faltam)).replace("{c}", String(presente))}` : ""}
      </p>
      {ganhou > 0 ? (
        <p className="text-[13px] font-semibold text-[#efe3c4]" data-testid="area-sequencia-presente">
          {ts.ganhou.replace("{c}", String(ganhou))}
        </p>
      ) : null}
    </section>
  );
}
