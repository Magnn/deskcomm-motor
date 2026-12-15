"use client";
/**
 * As peças do painel ao lado da conversa (pedido do dono em 14/12/2026: "bagunçado; quem usa é leigo").
 *
 * A ordem do painel segue a ordem das perguntas de quem atende, da mais urgente para a de consulta:
 *   1. QUEM é ela?            → cartão do contato (nome, telefone, se já é cliente)
 *   2. O QUE ela já comprou?   → produtos e extras, em linguagem de gente
 *   3. QUANTO vale e o que oferecer → Resumo da cliente (termômetro)
 *   4. O que está PENDENTE?    → demandas abertas, sempre visíveis
 *   5. O resto é consulta      → seções recolhidas, com o número de itens à vista
 *
 * Cada seção é o mesmo bloco (ícone, título, contagem, seta): repetição de forma é o que deixa
 * o olho achar as coisas sem ler. O conteúdo recolhido continua no DOM (`<details>` nativo):
 * acessível pelo teclado, e os testes que procuram campos dentro das seções seguem valendo.
 */
import type { ReactNode } from "react";

import { CaretDown, CheckCircle, Gift } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/hooks/i18n/useT";
import { ChipDeEtiqueta } from "@/components/tags/ChipDeEtiqueta";
import { etiquetasDoPainel } from "@/lib/contacts/etiquetas-do-painel";

export function Secao({
  titulo,
  icone,
  contagem,
  destaque,
  aberta = false,
  testId,
  children,
}: {
  titulo: string;
  icone: ReactNode;
  /** Quantos itens a seção guarda: dá para decidir abrir ou não sem abrir. */
  contagem?: number | null;
  /** Pede atenção (ex.: demanda sem próximo passo): a contagem fica âmbar. */
  destaque?: boolean;
  aberta?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <details open={aberta} data-testid={testId} className="group rounded-xl border border-border bg-surface shadow-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent" aria-hidden>
          {icone}
        </span>
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-text">{titulo}</h3>
        {contagem != null && (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
              destaque ? "bg-warning-bg text-warning-fg" : "bg-surface-elevated text-text-muted",
            )}
          >
            {contagem}
          </span>
        )}
        <CaretDown size={14} className="shrink-0 text-text-subtle transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}

function iniciais(nome: string): string {
  const partes = nome.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  return ((partes[0]![0] ?? "") + (partes.length > 1 ? partes[partes.length - 1]![0] : "")).toUpperCase();
}

/** +5569992326035 → +55 69 99232-6035. Só número do Brasil; o resto volta como veio. */
export function telefoneLegivel(tel: string): string {
  const d = tel.replace(/\D/g, "");
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : tel;
}

/** Cabeça do painel: quem é, se já é cliente e o que já comprou. As ações vêm de quem chama. */
export function CartaoDoContato({
  nome,
  telefone,
  tags,
  acoes,
  editor,
  idade,
  origem,
}: {
  nome: string;
  telefone: string | null;
  tags: string[];
  acoes: ReactNode;
  editor?: ReactNode;
  /** Anos completos; some quando não há data de nascimento. */
  idade?: number | null;
  /** De onde ela veio (anúncio, site…), logo abaixo do nome. */
  origem?: ReactNode;
}) {
  const t = useT();
  const e = etiquetasDoPainel(tags);
  const comprou = e.produtos.length > 0 || e.extras.length > 0;

  return (
    // `shrink-0`: o painel é uma coluna flex de altura fixa; com `overflow-hidden` o cartão era ESPREMIDO (e cortava os
    // botões) em vez de a coluna rolar, quando o conteúdo passava da altura da tela.
    <section data-testid="inbox-contato" className="shrink-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
      <div className="bg-gradient-to-b from-accent-soft/60 to-surface px-4 pb-3 pt-4">
        <div className="flex items-start gap-3">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-base font-semibold text-accent-foreground ring-4 ring-surface"
            aria-hidden
          >
            {iniciais(nome)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 break-words text-base font-semibold leading-tight text-text" title={nome}>
              {nome}
            </div>
            {(telefone || idade != null) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-text-muted">
                {telefone && <span className="font-mono">{telefoneLegivel(telefone)}</span>}
                {idade != null && (
                  <span data-testid="contato-idade" className="font-medium text-text">
                    {idade} {t("anos")}
                  </span>
                )}
              </div>
            )}
          </div>
          <span
            data-testid="contato-situacao"
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
              e.ehCliente ? "bg-success-bg text-success-fg" : "bg-surface-elevated text-text-muted",
            )}
          >
            {e.ehCliente ? t("Cliente") : t("Lead")}
          </span>
        </div>
        {origem}
      </div>

      {comprou && (
        <div className="space-y-2.5 border-t border-border px-4 py-3" data-testid="contato-comprou">
          {e.produtos.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-text-muted">{t("Já comprou")}</div>
              <ul className="flex flex-wrap gap-1.5">
                {e.produtos.map((p) => (
                  <li key={p} className="inline-flex items-center gap-1 rounded-md bg-success-bg px-2 py-1 text-xs font-medium text-success-fg">
                    <CheckCircle size={13} weight="fill" aria-hidden /> {p}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {e.extras.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-text-muted">{t("Extras")}</div>
              <ul className="flex flex-wrap gap-1.5">
                {e.extras.map((x) => (
                  <li key={x} className="inline-flex items-center gap-1 rounded-md bg-cat-violet-bg px-2 py-1 text-xs font-medium text-cat-violet-fg">
                    <Gift size={13} aria-hidden /> {x}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {(e.livres.length > 0 || e.tecnicas.length > 0) && (
        <div className="border-t border-border px-4 py-3">
          {e.livres.length > 0 && (
            <>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-text-muted">{t("Etiquetas")}</div>
              <div className="flex flex-wrap gap-1">
                {e.livres.map((tag) => (
                  <ChipDeEtiqueta key={tag} tag={tag} className="px-2 py-0.5 text-[11px]" />
                ))}
              </div>
            </>
          )}
          {e.tecnicas.length > 0 && (
            <details className={cn("text-xs text-text-muted", e.livres.length > 0 && "mt-2")}>
              <summary className="cursor-pointer select-none hover:text-text">
                {e.comprovantes > 0
                  ? `${e.comprovantes} ${e.comprovantes === 1 ? t("comprovante registrado") : t("comprovantes registrados")} · ${t("ver marcas do sistema")}`
                  : t("Ver marcas do sistema")}
              </summary>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {e.tecnicas.map((tag) => (
                  <span key={tag} className="max-w-full truncate rounded-md bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px]" title={tag}>
                    {tag}
                  </span>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5 border-t border-border bg-surface-elevated/50 p-2.5">{acoes}</div>
      {editor && <div className="border-t border-border p-3">{editor}</div>}
    </section>
  );
}
