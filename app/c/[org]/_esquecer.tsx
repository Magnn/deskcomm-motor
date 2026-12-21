"use client";

/** O botão "Esquecer" de `_memoria.tsx`: pede confirmação, esquece de verdade (`/memoria`) e redesenha a aba. */
import * as React from "react";
import { useRouter } from "next/navigation";

import type { OQueEsquecer } from "@/lib/area-do-cliente/memoria";

import { postarJson } from "./_circulo";
import { type TextosDaArea } from "./_client";
import { DETALHE } from "./_tema";

export interface TextosDoEsquecer {
  certeza: string;
  sim: string;
  cancelar: string;
  pronto: string;
}

export function BotaoEsquecer({ slug, oQue, rotulo, te, tx }: { slug: string; oQue: OQueEsquecer; rotulo: string; te: TextosDoEsquecer; tx: TextosDaArea }) {
  const router = useRouter();
  const [estado, setEstado] = React.useState<"parado" | "confirmando" | "enviando" | "pronto">("parado");
  const [erro, setErro] = React.useState<string | null>(null);

  const esquecer = async () => {
    setEstado("enviando");
    setErro(null);
    const r = await postarJson<{ mudou: boolean }>(`/api/v1/area/publica/${slug}/memoria`, { o_que: oQue }, tx);
    if (!r.ok) {
      setErro(r.mensagem);
      setEstado("confirmando");
      return;
    }
    setEstado("pronto");
    router.refresh();
  };

  if (estado === "pronto") return <p className={`${DETALHE} mt-2`} aria-live="polite">{te.pronto}</p>;
  if (estado === "parado") {
    return (
      <button type="button" onClick={() => setEstado("confirmando")} className="mt-1 min-h-11 text-[13px] font-semibold text-[#e7d9b8] underline underline-offset-4" data-testid={`area-esquecer-${oQue}`}>
        {rotulo}
      </button>
    );
  }
  return (
    <div className="mt-2 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-[#f0b070]/40" role="group" aria-label={rotulo}>
      <p className="text-[14px] text-[#f2eadb]">{te.certeza}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => void esquecer()}
          disabled={estado === "enviando"}
          className="min-h-11 rounded-full bg-[#f0b070] px-4 text-[14px] font-semibold text-[#0f231e] disabled:opacity-60"
          data-testid={`area-esquecer-${oQue}-sim`}
        >
          {te.sim}
        </button>
        <button type="button" onClick={() => setEstado("parado")} disabled={estado === "enviando"} className="min-h-11 rounded-full px-4 text-[14px] text-[#c4d3c5] ring-1 ring-white/15">
          {te.cancelar}
        </button>
      </div>
      {erro ? <p className={`${DETALHE} mt-2`}>{erro}</p> : null}
    </div>
  );
}
