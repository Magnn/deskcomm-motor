"use client";
/**
 * O RESUMO DA CLIENTE no painel da conversa (pedido do dono em 07/12/2026): a temperatura do lead, quanto ela já
 * deixou, a entrada (a primeira compra), os dias em que ela compra e a próxima oferta pela regra da oferta proativa.
 * Dados de `GET /api/v1/contacts/[id]/resumo-da-cliente`; só leitura.
 */
import { useQuery } from "@tanstack/react-query";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { EstadoNoApp } from "@/lib/area-do-cliente/jornada";
import { rotulosDoEstado } from "@/lib/area-do-cliente/jornada-rotulos";
import { CalendarCheck, CalendarDots, Cpu, DeviceMobile, Gauge, Gift, Lightbulb } from "@/lib/ui/icons";

import { LucroDaCliente } from "./LucroDaCliente";

interface Compra {
  produto: string | null;
  valor_cents: number;
  em: string;
}

export interface OrigemDoResumo {
  canal: "anuncio" | "site" | "quiz" | "whatsapp" | "social" | "manual" | "outro";
  rede: string | null;
  posicao: string | null;
  formato: "video" | "imagem" | null;
  titulo: string | null;
}

export interface Resumo {
  origem: OrigemDoResumo;
  idade: number | null;
  restante: { valor_cents: number; combinado_para: string | null } | null;
  app: { ultimo_acesso: string | null; estado?: EstadoNoApp | null } | null;
  custo_ia: { usd_cents: number; chamadas: number; sem_preco: number } | null;
  temperatura: { faixa: string; probabilidade: number | null; motivo: string | null } | null;
  cliente_desde: string;
  faturamento_cents: number;
  compras: number;
  entrada: Compra | null;
  ultima: Compra | null;
  dias_desde_a_ultima: number | null;
  dias_da_semana: { dia: number; compras: number }[];
  intervalo_medio_dias: number | null;
  sugestao:
    | { produto: string; preco_cents: number | null; passo_menor: boolean; ja_ouviu: boolean }
    | { produto: null; porque: string }
    | null;
}

const reais = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

const FAIXA = {
  quente: { texto: "text-error", fundo: "bg-error", suave: "bg-error-bg" },
  morno: { texto: "text-warning", fundo: "bg-warning", suave: "bg-warning-bg" },
  frio: { texto: "text-info", fundo: "bg-info", suave: "bg-info-bg" },
} as const;
const corDaFaixa = (faixa: string | undefined) => FAIXA[faixa as keyof typeof FAIXA] ?? { texto: "text-text-muted", fundo: "bg-border-strong", suave: "bg-surface-elevated" };

/** O termômetro: o tubo vai do frio (embaixo) ao quente (em cima) e enche até o grau da cliente (0–100). */
function Termometro({ grau, faixa }: { grau: number | null; faixa: string | undefined }) {
  const cor = corDaFaixa(faixa);
  const nivel = Math.max(0, Math.min(100, grau ?? 0));
  return (
    <div className="flex items-end gap-1.5" data-testid="termometro" aria-label={grau == null ? undefined : `${Math.round(nivel)}°`}>
      <div className="flex h-28 flex-col justify-between pb-6 text-[10px] leading-none text-text-subtle" aria-hidden>
        <span>100</span>
        <span>50</span>
        <span>0</span>
      </div>
      <div className="flex flex-col items-center">
        <div className="relative h-24 w-3.5 overflow-hidden rounded-t-full border border-border bg-surface-elevated">
          <div className="absolute inset-0 bg-gradient-to-t from-info via-warning to-error" />
          <div className="absolute inset-x-0 top-0 bg-surface-elevated transition-[height] duration-700" style={{ height: `${100 - nivel}%` }} />
          <div className="absolute inset-x-0 top-1/2 border-t border-border" />
        </div>
        <div className={`-mt-0.5 h-6 w-6 rounded-full border-2 border-surface shadow-sm ring-1 ring-border ${cor.fundo}`} />
      </div>
    </div>
  );
}

function Linha({ rotulo, icone, children, testId }: { rotulo: string; icone: React.ReactNode; children: React.ReactNode; testId: string }) {
  return (
    <div className="flex gap-2.5" data-testid={testId}>
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">{icone}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium uppercase tracking-wide text-text-muted">{rotulo}</div>
        <div className="text-sm text-text">{children}</div>
      </div>
    </div>
  );
}

/** Uma leitura só para o cartão do contato e o resumo: a mesma chave, o react-query não pede duas vezes. */
export function useResumoDaCliente(contactId: string | null | undefined) {
  return useQuery({
    queryKey: ["resumo-da-cliente", contactId],
    queryFn: () => apiClient.get<{ data: Resumo }>(`/api/v1/contacts/${contactId}/resumo-da-cliente`),
    staleTime: 60_000,
    enabled: Boolean(contactId),
  });
}

const dolares = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(cents / 100);

function diasAtras(iso: string, agora = Date.now()): number {
  return Math.max(0, Math.floor((agora - Date.parse(iso)) / 86_400_000));
}

export function ResumoDaCliente({ contactId }: { contactId: string }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const q = useResumoDaCliente(contactId);
  const data = (iso: string) => new Date(iso).toLocaleDateString(tag, { day: "2-digit", month: "2-digit", year: "2-digit" });
  const diaDaSemana = (d: number) => new Date(2026, 10, 1 + d).toLocaleDateString(tag, { weekday: "short" });
  const faixas: Record<string, string> = { quente: t("Quente"), morno: t("Morno"), frio: t("Frio") };
  const porques: Record<string, string> = {
    recusou_ou_fragil: t("Não oferecer agora: ela recusou ou está num momento difícil."),
    em_pausa: t("Em pausa depois de uma recusa ou de falta de dinheiro."),
    nenhuma_cabe: t("Nenhuma oferta do catálogo cabe nela agora."),
    sem_oferta_proativa: t("A oferta proativa está desligada no agente."),
    sem_conversa: t("Sem conversa para ler."),
  };

  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.isError || !q.data) {
    return (
      <Card className="p-3 text-xs text-text-muted" data-testid="resumo-da-cliente-erro">
        {t("Não consegui ler o resumo da cliente.")}{" "}
        <button type="button" className="underline" onClick={() => void q.refetch()}>
          {t("Tentar de novo")}
        </button>
      </Card>
    );
  }
  const r = q.data.data;
  const s = r.sugestao;

  return (
    <section data-testid="resumo-da-cliente" className="rounded-2xl border border-border bg-surface shadow-sm">
      <div className="flex items-center gap-2.5 px-3 pt-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent" aria-hidden><Gauge size={15} /></span>
        <h3 className="text-sm font-semibold text-text">{t("Resumo da cliente")}</h3>
      </div>
      <div className="space-y-3.5 p-3">
        {r.restante != null && (
          <div data-testid="resumo-restante" className="flex items-center gap-3 rounded-lg border border-warning/40 bg-warning-bg px-3 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-warning text-surface" aria-hidden>
              <CalendarCheck size={17} weight="bold" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium uppercase tracking-wide text-warning-fg">{t("Falta pagar")}</div>
              <div className="font-mono text-xl font-semibold leading-tight text-warning-fg">{reais(r.restante.valor_cents)}</div>
              <div className="text-xs text-warning-fg">
                {r.restante.combinado_para
                  ? `${t("Combinado para")} ${new Date(r.restante.combinado_para).toLocaleDateString(tag, { weekday: "short", day: "2-digit", month: "2-digit" })}`
                  : t("Sem dia combinado")}
              </div>
            </div>
          </div>
        )}
        <div className="space-y-3 rounded-lg border border-border bg-surface p-3">
          <div data-testid="resumo-temperatura" className="flex items-center gap-3" title={r.temperatura?.motivo ?? undefined}>
            <Termometro grau={r.temperatura?.probabilidade ?? null} faixa={r.temperatura?.faixa} />
            <div className="space-y-1">
              <div className="text-[11px] font-medium uppercase tracking-wide text-text-muted">{t("Temperatura")}</div>
              {r.temperatura ? (
                <>
                  <div className={`font-mono text-3xl font-semibold leading-none ${corDaFaixa(r.temperatura.faixa).texto}`}>
                    {r.temperatura.probabilidade != null ? `${Math.round(r.temperatura.probabilidade)}°` : "—"}
                  </div>
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${corDaFaixa(r.temperatura.faixa).suave} ${corDaFaixa(r.temperatura.faixa).texto}`}>
                    {faixas[r.temperatura.faixa] ?? r.temperatura.faixa}
                  </span>
                  <div className="text-[11px] text-text-muted">{t("de chance de comprar")}</div>
                </>
              ) : (
                <div className="text-sm text-text-muted">{t("Ainda sem nota")}</div>
              )}
            </div>
          </div>
          <div data-testid="resumo-faturamento" className="rounded-md bg-success-bg px-3 py-2">
            <div className="text-[11px] font-medium uppercase tracking-wide text-success-fg">{t("Faturamento total")}</div>
            <div className="mt-0.5 font-mono text-2xl font-semibold leading-tight text-success-fg">{reais(r.faturamento_cents)}</div>
            <div className="mt-0.5 text-xs text-success-fg">
              {r.compras} {r.compras === 1 ? t("compra") : t("compras")}
              {r.compras > 0 ? ` · ${t("média")} ${reais(Math.round(r.faturamento_cents / r.compras))}` : ""}
            </div>
          </div>
          <LucroDaCliente contactId={contactId} />
        </div>

        <Linha rotulo={t("Entrada")} icone={<Gift size={15} />} testId="resumo-entrada">
          {r.entrada ? (
            <>
              {r.entrada.produto ?? t("Compra")} · {reais(r.entrada.valor_cents)}{" "}
              <span className="text-xs text-text-muted">{t("em")} {data(r.entrada.em)}</span>
            </>
          ) : (
            <span className="text-text-muted">{t("Ainda não comprou")}</span>
          )}
          <div className="text-xs text-text-muted">
            {t("Cliente desde")} {data(r.cliente_desde)}
          </div>
        </Linha>

        <Linha rotulo={t("Dias que ela compra")} icone={<CalendarDots size={15} />} testId="resumo-dias">
          {r.compras === 0 ? (
            <span className="text-text-muted">—</span>
          ) : (
            <>
              <div className="capitalize">
                {r.dias_da_semana.map((d) => `${diaDaSemana(d.dia)} (${d.compras})`).join(", ")}
              </div>
              <div className="text-xs text-text-muted">
                {r.dias_desde_a_ultima === 0
                  ? t("Última compra hoje")
                  : `${t("Última compra há")} ${r.dias_desde_a_ultima} ${r.dias_desde_a_ultima === 1 ? t("dia") : t("dias")}`}
                {r.intervalo_medio_dias != null ? ` · ${t("compra a cada")} ~${r.intervalo_medio_dias} ${t("dias")}` : ""}
              </div>
            </>
          )}
        </Linha>

        <Linha rotulo={t("Usa o app")} icone={<DeviceMobile size={15} />} testId="resumo-app">
          {r.app == null ? (
            <span className="text-text-muted">—</span>
          ) : r.app.ultimo_acesso === null ? (
            <span className="text-text-muted">{t("Nunca entrou")}</span>
          ) : (
            <>
              <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-success align-middle" aria-hidden />
              {diasAtras(r.app.ultimo_acesso) === 0
                ? t("Entrou hoje")
                : `${t("Entrou há")} ${diasAtras(r.app.ultimo_acesso)} ${diasAtras(r.app.ultimo_acesso) === 1 ? t("dia") : t("dias")}`}
            </>
          )}
          {/* "Nunca entrou" já diz o estado de quem só foi convidada. */}
          {r.app?.estado && r.app.ultimo_acesso ? (
            <div className="text-xs text-text-muted" title={rotulosDoEstado(t)[r.app.estado].quer_dizer} data-testid="resumo-app-estado">
              {rotulosDoEstado(t)[r.app.estado].nome}
            </div>
          ) : null}
        </Linha>

        <Linha rotulo={t("Custo de IA com ela")} icone={<Cpu size={15} />} testId="resumo-custo-ia">
          {r.custo_ia == null ? (
            <span className="text-text-muted">—</span>
          ) : (
            <>
              <span className="font-mono">{dolares(r.custo_ia.usd_cents)}</span>
              <span className="text-xs text-text-muted">
                {" "}
                · {r.custo_ia.chamadas} {r.custo_ia.chamadas === 1 ? t("resposta da IA") : t("respostas da IA")}
              </span>
              {r.custo_ia.sem_preco > 0 && (
                <div className="text-xs text-text-muted">{t("Algumas chamadas sem preço conhecido: o custo real é um pouco maior.")}</div>
              )}
            </>
          )}
        </Linha>

        <Linha rotulo={t("Sugestão de oferta")} icone={<Lightbulb size={15} />} testId="resumo-sugestao">
          {s === null ? (
            <span className="text-text-muted">{t("Não consegui calcular agora.")}</span>
          ) : s.produto ? (
            <>
              <div className="mt-1 rounded-md border border-accent-soft bg-accent-soft/40 px-2.5 py-1.5">
                <div className="font-medium">{s.produto}</div>
                {s.preco_cents != null ? <div className="font-mono text-base font-semibold text-accent">{reais(s.preco_cents)}</div> : null}
              </div>
              <div className="mt-1 text-xs text-text-muted">
                {s.passo_menor ? t("Passo menor: ela falou de dinheiro.") : s.ja_ouviu ? t("Ela já ouviu esta oferta antes.") : t("Ela ainda não ouviu esta oferta.")}
              </div>
            </>
          ) : (
            <span className="text-text-muted">{"porque" in s ? (porques[s.porque] ?? s.porque) : null}</span>
          )}
        </Linha>
      </div>
    </section>
  );
}
