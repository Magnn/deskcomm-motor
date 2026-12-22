"use client";

import dynamic from "next/dynamic";

import type { SegmentErrorProps } from "@/components/feedback/SegmentError";

// Carregada só quando há erro: o `SegmentError` traduz com `useT`, que leva o dicionário inteiro do produto
// (~1,2 MB de JS). Este boundary envolve TODAS as páginas — a área da cliente inclusive, que traduz pelo
// servidor e não usa esse dicionário. Importado direto, ele ia no primeiro carregamento de toda página.
// Se o pedaço não carregar (sem rede), o erro sobe para `global-error.tsx`, que não depende de nada disto.
const SegmentError = dynamic(() => import("@/components/feedback/SegmentError").then((m) => m.SegmentError));

export default function RootError(props: SegmentErrorProps) {
  return <SegmentError {...props} segment="root" />;
}
