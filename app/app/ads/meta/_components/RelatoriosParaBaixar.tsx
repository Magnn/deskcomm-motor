"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";

/**
 * Baixar o relatório da conta e do período que a tela já mostra: o completo em PDF, com a marca da
 * empresa, ou uma planilha simples de um recorte.
 *
 * `fetch` e não link direto: o PDF leva de 10 a 60 segundos (são várias leituras na Meta e as imagens
 * das peças), e quem clica precisa ver que está gerando — e, se a Meta recusar, ler o motivo em vez de
 * baixar um arquivo com JSON de erro dentro.
 */

const PLANILHAS: { tipo: string; rotulo: string }[] = [
  { tipo: "campanhas", rotulo: "Campanhas" },
  { tipo: "conjuntos", rotulo: "Conjuntos" },
  { tipo: "anuncios", rotulo: "Anúncios" },
  { tipo: "pecas", rotulo: "Peças (criativos somados)" },
  { tipo: "dias", rotulo: "Dia a dia" },
  { tipo: "publico", rotulo: "Idade e gênero" },
  { tipo: "vendas", rotulo: "Vendas por anúncio" },
];

interface Props {
  contaId: string | null;
  de: string;
  ate: string;
  /** Frase da tela para cada `error.code` da rota — a mesma tabela do resto do painel. */
  mensagemDoCodigo: (codigo: string | null) => string;
}

function nomeDoArquivo(cabecalho: string | null, padrao: string): string {
  const casou = cabecalho?.match(/filename="([^"]+)"/);
  return casou?.[1] ?? padrao;
}

export function RelatoriosParaBaixar({ contaId, de, ate, mensagemDoCodigo }: Props) {
  const t = useT();
  const [imposto, setImposto] = useState("");
  const [para, setPara] = useState("");
  const [gerando, setGerando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function baixar(saida: string) {
    if (!contaId) return;
    setErro(null);
    setGerando(saida);
    try {
      const parametros = new URLSearchParams({ account_id: contaId, from: de, to: ate, saida });
      if (imposto.trim()) parametros.set("imposto", imposto.trim());
      if (para.trim() && saida === "completo") parametros.set("para", para.trim());
      const resposta = await fetch(`/api/v1/ads/meta/relatorio?${parametros.toString()}`, { credentials: "same-origin" });
      if (!resposta.ok) {
        const corpo = (await resposta.json().catch(() => null)) as { error?: { code?: string } } | null;
        setErro(mensagemDoCodigo(corpo?.error?.code ?? null));
        return;
      }
      const arquivo = await resposta.blob();
      const url = URL.createObjectURL(arquivo);
      const a = document.createElement("a");
      a.href = url;
      a.download = nomeDoArquivo(resposta.headers.get("content-disposition"), saida === "completo" ? "relatorio.pdf" : `${saida}.csv`);
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErro(mensagemDoCodigo(null));
    } finally {
      setGerando(null);
    }
  }

  return (
    <section className="rounded-md border p-4" aria-labelledby="titulo-relatorios">
      <h2 id="titulo-relatorios" className="text-base font-semibold">
        {t("Baixar relatório")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("Da conta e do período escolhidos acima. O completo sai em PDF com a sua marca; as planilhas abrem no Excel.")}
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="relatorio-para">{t("Para quem (aparece na capa)")}</Label>
          <Input id="relatorio-para" className="w-64" maxLength={80} value={para} onChange={(e) => setPara(e.target.value)} placeholder={t("Nome do cliente")} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="relatorio-imposto">{t("Imposto da Meta (%)")}</Label>
          <Input
            id="relatorio-imposto"
            className="w-36"
            inputMode="decimal"
            value={imposto}
            onChange={(e) => setImposto(e.target.value.replace(/[^\d.,]/g, "").slice(0, 5))}
            placeholder={t("ex.: 13,83")}
          />
        </div>
        <Button onClick={() => void baixar("completo")} disabled={!contaId || gerando !== null}>
          {gerando === "completo" ? t("Gerando o PDF… (até 1 minuto)") : t("Baixar relatório completo (PDF)")}
        </Button>
      </div>

      <div className="mt-4">
        <p className="text-sm font-medium">{t("Planilhas simples (CSV)")}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {PLANILHAS.map((p) => (
            <Button key={p.tipo} variant="outline" size="sm" onClick={() => void baixar(p.tipo)} disabled={!contaId || gerando !== null}>
              {gerando === p.tipo ? t("Gerando…") : t(p.rotulo)}
            </Button>
          ))}
        </div>
      </div>

      {erro && (
        <p role="alert" className="mt-3 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm">
          {erro}
        </p>
      )}
    </section>
  );
}
