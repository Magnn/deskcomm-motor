"use client";
/**
 * COMPARTILHAR A CARTA NO STATUS (`/c/[org]/carta-de-hoje`): aparece depois que ela revela a carta. No celular abre o
 * compartilhar do sistema com a imagem (WhatsApp, Instagram); sem ele, baixa. A legenda leva o link pessoal de
 * indicação quando existe — quem chega por ele vira crédito para ela (o laço viral, às claras).
 */
import * as React from "react";
import { Share2 } from "@/components/area/icones";

import { EVENTO_CARTA_REVELADA } from "@/lib/area-do-cliente/ritual";

import { BOTAO } from "./_tema";

export interface TextosDoCompartilhar {
  compartilhar: string;
  preparando: string;
  baixada: string;
  naoDeu: string;
  legenda: string;
}

export function CompartilharCarta({ slug, cor, jaRevelada, link, tc }: { slug: string; cor: string; jaRevelada: boolean; link: string; tc: TextosDoCompartilhar }) {
  const [revelada, setRevelada] = React.useState(jaRevelada);
  const [estado, setEstado] = React.useState<"parado" | "preparando" | "baixada" | "erro">("parado");
  React.useEffect(() => {
    const aoRevelar = () => setRevelada(true);
    window.addEventListener(EVENTO_CARTA_REVELADA, aoRevelar);
    return () => window.removeEventListener(EVENTO_CARTA_REVELADA, aoRevelar);
  }, []);
  if (!revelada) return null;

  const compartilhar = async () => {
    setEstado("preparando");
    try {
      const res = await fetch(`/c/${slug}/carta-de-hoje`, { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      const arquivo = new File([await res.blob()], "minha-carta-de-hoje.png", { type: "image/png" });
      const texto = tc.legenda.replace("{link}", link);
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [arquivo] })) {
        await navigator.share({ files: [arquivo], text: texto });
        setEstado("parado");
        return;
      }
      const url = URL.createObjectURL(arquivo);
      const a = document.createElement("a");
      a.href = url;
      a.download = arquivo.name;
      a.click();
      URL.revokeObjectURL(url);
      setEstado("baixada");
    } catch (err) {
      // Cancelar o compartilhamento não é erro.
      setEstado(err instanceof DOMException && err.name === "AbortError" ? "parado" : "erro");
    }
  };

  return (
    <div className="flex flex-col items-center" data-testid="area-compartilhar-carta">
      <button
        type="button"
        onClick={() => void compartilhar()}
        disabled={estado === "preparando"}
        className={`${BOTAO} min-h-11`}
        style={{ background: cor, color: "#1b1433" }}
      >
        <Share2 className="size-4" aria-hidden />
        {estado === "preparando" ? tc.preparando : tc.compartilhar}
      </button>
      {estado === "baixada" ? <p className="mt-2 text-center text-sm text-[#8fd6a8]">{tc.baixada}</p> : null}
      {estado === "erro" ? (
        <p role="alert" className="mt-2 text-center text-sm text-[#f3a493]">
          {tc.naoDeu}
        </p>
      ) : null}
    </div>
  );
}
