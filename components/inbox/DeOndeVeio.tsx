"use client";
/**
 * DE ONDE ELA VEIO, no cartão do contato: o canal (anúncio, site, quiz…), a rede (Instagram ou Facebook),
 * a posição (feed, stories, reels) quando a plataforma disse, o formato e o nome do anúncio.
 *
 * A origem vem do resumo da cliente (o que a entrada já guardou). O nome da campanha e do anúncio vem de
 * `GET /contacts/[id]/hierarquia-do-anuncio`, num pedido à parte: ele pode esperar a Meta, e o cartão não.
 * Posição desconhecida não vira palpite — no clique para o WhatsApp a Meta não a manda por pessoa.
 */
import { useQuery } from "@tanstack/react-query";

import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { FacebookLogo, Globe, InstagramLogo, Megaphone, WhatsappLogo } from "@/lib/ui/icons";

import type { OrigemDoResumo } from "./ResumoDaCliente";

interface Hierarquia {
  ad_name: string | null;
  adset_name: string | null;
  campaign_name: string | null;
}

const POSICOES: Record<string, string> = { Feed: "Feed", Stories: "Story", Story: "Story", Reels: "Reels" };

export function DeOndeVeio({ contactId, origem }: { contactId: string; origem: OrigemDoResumo }) {
  const t = useT();
  const temAnuncio = origem.canal === "anuncio" || origem.canal === "site";
  const h = useQuery({
    queryKey: ["hierarquia-do-anuncio", contactId],
    queryFn: () => apiClient.get<{ data: Hierarquia }>(`/api/v1/contacts/${contactId}/hierarquia-do-anuncio`),
    staleTime: 10 * 60_000,
    enabled: temAnuncio,
  });

  const canais: Record<OrigemDoResumo["canal"], string> = {
    anuncio: t("Anúncio para o WhatsApp"),
    site: t("Anúncio pelo site"),
    quiz: t("Quiz"),
    whatsapp: t("Chamou direto no WhatsApp"),
    social: t("Redes sociais"),
    manual: t("Cadastrado à mão"),
    outro: t("Origem não registrada"),
  };
  const Icone =
    origem.rede === "Instagram" ? InstagramLogo
    : origem.rede === "Facebook" ? FacebookLogo
    : origem.canal === "whatsapp" ? WhatsappLogo
    : origem.canal === "anuncio" ? Megaphone
    : Globe;
  const detalhes = [
    origem.rede,
    origem.posicao ? (POSICOES[origem.posicao] ?? origem.posicao) : null,
    origem.formato === "video" ? t("vídeo") : origem.formato === "imagem" ? t("imagem") : null,
  ].filter(Boolean);
  const nomes = h.data?.data;
  const anuncio = nomes?.ad_name ?? origem.titulo;

  return (
    <div data-testid="contato-origem" className="mt-3 flex items-start gap-2.5 rounded-lg border border-border bg-surface/80 px-2.5 py-2">
      <span
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${origem.rede === "Instagram" ? "bg-cat-pink-bg text-cat-pink-fg" : origem.rede === "Facebook" ? "bg-info-bg text-info" : "bg-accent-soft text-accent"}`}
        aria-hidden
      >
        <Icone size={15} weight="fill" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium uppercase tracking-wide text-text-muted">{t("De onde veio")}</div>
        <div className="text-sm font-medium text-text">
          {canais[origem.canal]}
          {detalhes.length > 0 && <span className="font-normal text-text-muted"> · {detalhes.join(" · ")}</span>}
        </div>
        {anuncio && (
          <div className="truncate text-xs text-text-muted" title={anuncio}>
            {t("Anúncio")}: {anuncio}
          </div>
        )}
        {nomes?.campaign_name && (
          <div className="truncate text-xs text-text-subtle" title={nomes.campaign_name}>
            {t("Campanha")}: {nomes.campaign_name}
          </div>
        )}
      </div>
    </div>
  );
}
