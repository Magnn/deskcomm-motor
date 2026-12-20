"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";

type Chave = "compradoras" | "recompra" | "sem_comprar";

interface Estado {
  automatico: boolean;
  ultimo_envio: string | null;
  ultimo_erro: string | null;
  enviadas: Partial<Record<Chave, number>>;
}

const ROTA = "/api/v1/ads/meta/publico-de-compradoras";

/**
 * Os públicos automáticos na conta de anúncios (`app/api/v1/ads/meta/publico-de-compradoras`): enviar agora e
 * "atualizar sozinho todo dia" (cron `publicos-de-anuncio`). Só quem pode gerenciar vê. Enviar não gasta nada.
 */
export function PublicoDasCompradoras() {
  const t = useT();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mudando, setMudando] = useState(false);

  useEffect(() => {
    apiClient
      .get<{ data: Estado }>(ROTA)
      .then((r) => setEstado(r.data))
      .catch(() => setEstado(null));
  }, []);

  async function enviar() {
    setEnviando(true);
    try {
      const r = await apiClient.post<{ data: { publicos: { chave: Chave; enviadas: number }[] } }>(ROTA, {});
      const enviadas = Object.fromEntries(r.data.publicos.map((p) => [p.chave, p.enviadas]));
      setEstado((e) => ({ automatico: e?.automatico ?? false, ultimo_envio: new Date().toISOString(), ultimo_erro: null, enviadas }));
      toast.success(t("Públicos enviados à Meta."));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("Não consegui enviar o público agora. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  }

  async function alternar(automatico: boolean) {
    setMudando(true);
    try {
      const r = await apiClient.patch<{ data: Estado }>(ROTA, { automatico });
      setEstado(r.data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("Não consegui salvar. Tente de novo."));
    } finally {
      setMudando(false);
    }
  }

  const rotulos: Record<Chave, string> = {
    compradoras: t("compradoras"),
    recompra: t("compraram 2+ vezes"),
    sem_comprar: t("conversaram sem comprar"),
  };
  const enviadas = estado ? (Object.keys(rotulos) as Chave[]).filter((k) => estado.enviadas[k] !== undefined) : [];

  return (
    <section className="rounded-md border p-4">
      <h2 className="text-base font-semibold">{t("Públicos das clientes")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        {t(
          "Três públicos personalizados na sua conta de anúncios, trocados por inteiro a cada envio: quem já pagou, quem pagou duas vezes ou mais (a melhor base para público semelhante) e quem conversou nos últimos 30 dias sem comprar (para remarketing; quem compra sai no envio seguinte). Só vai o código criptografado do telefone e do e-mail; nada é gasto.",
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <Button onClick={enviar} disabled={enviando} className="min-h-11">
          {enviando ? t("Enviando…") : estado?.ultimo_envio ? t("Atualizar agora") : t("Enviar públicos")}
        </Button>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Switch checked={estado?.automatico ?? false} disabled={!estado || mudando} onCheckedChange={alternar} />
          {t("Atualizar sozinho todo dia")}
        </label>
      </div>
      {estado?.ultimo_envio && (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Último envio")}: {new Date(estado.ultimo_envio).toLocaleString()}
          {enviadas.length > 0 && ` · ${enviadas.map((k) => `${estado.enviadas[k]} ${rotulos[k]}`).join(" · ")}`}
        </p>
      )}
      {estado?.ultimo_erro && (
        <p className="mt-1 text-sm text-destructive" role="alert">
          {t("O último envio automático falhou")}: {estado.ultimo_erro}
        </p>
      )}
    </section>
  );
}
