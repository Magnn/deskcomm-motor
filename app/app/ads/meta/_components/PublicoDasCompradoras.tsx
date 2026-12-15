"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";

/**
 * O público das compradoras na conta de anúncios (`app/api/v1/ads/meta/publico-de-compradoras`). Só quem pode
 * gerenciar vê o botão. Enviar não gasta nada: o público fica na conta para semelhante e exclusão.
 */
export function PublicoDasCompradoras() {
  const t = useT();
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<{ enviadas: number; criado: boolean } | null>(null);

  async function enviar() {
    setEnviando(true);
    try {
      const r = await apiClient.post<{ data: { enviadas: number; criado: boolean } }>("/api/v1/ads/meta/publico-de-compradoras", {});
      setFeito(r.data);
      toast.success(t("Compradoras enviadas à Meta."));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("Não consegui enviar o público agora. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="rounded-md border p-4">
      <h2 className="text-base font-semibold">{t("Público das compradoras")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        {t(
          "Envia quem já pagou para a sua conta de anúncios como público personalizado. Com ele você cria um público semelhante (gente parecida com quem compra) e tira as clientes dos anúncios de entrada. Só vai o código criptografado do telefone e do e-mail; nada é gasto.",
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={enviar} disabled={enviando} className="min-h-11">
          {enviando ? t("Enviando…") : feito ? t("Atualizar público") : t("Enviar compradoras")}
        </Button>
        {feito && (
          <span className="text-sm text-muted-foreground">
            {feito.enviadas} {t("compradoras enviadas")}
            {feito.criado ? ` · ${t("público criado: Compradoras (acassIA)")}` : ""}
          </span>
        )}
      </div>
    </section>
  );
}
