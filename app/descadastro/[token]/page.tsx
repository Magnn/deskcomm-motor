/**
 * /descadastro/<token> — a página que o rodapé do e-mail de campanha abre.
 * Mostra de quem é a lista e um botão; só o botão (POST) descadastra — ver
 * `app/api/v1/publico/descadastro/[token]/route.ts`. Sem conta: o direito é o
 * token assinado.
 */
import type { Metadata } from "next";

import { marcaDaSaida } from "@/lib/branding/saida";
import { lerTokenDeDescadastro } from "@/lib/campanhas/email";
import { traduzir } from "@/lib/i18n/dicionario";
import { idiomaDoVisitante } from "@/lib/i18n/idiomaAnonimo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const idioma = await idiomaDoVisitante(null);
  return { title: traduzir("Descadastrar e-mail", idioma), robots: { index: false, follow: false } };
}

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ feito?: string }> };

export default async function PaginaDoDescadastro({ params, searchParams }: Props) {
  const { token } = await params;
  const { feito } = await searchParams;
  const idioma = await idiomaDoVisitante(null);
  const t = (texto: string) => traduzir(texto, idioma);
  const alvo = lerTokenDeDescadastro(token);
  const remetente = alvo ? (await marcaDaSaida(alvo.organizationId)).nome : "";

  return (
    <main className="min-h-dvh bg-[#f6f3ee] px-4 py-12 text-[#22192e]">
      <div className="mx-auto w-full max-w-md rounded-3xl bg-white p-6 shadow-sm">
        {!alvo ? (
          <p>{t("Este link de descadastro não é válido.")}</p>
        ) : feito ? (
          <>
            <h1 className="text-lg font-semibold">{t("Pronto, você saiu da lista.")}</h1>
            <p className="mt-2 text-sm">{t("Você não vai mais receber e-mails de campanha de")} {remetente}.</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-semibold">{t("Não quer mais receber nossos e-mails?")}</h1>
            <p className="mt-2 text-sm">
              {t("Confirme para deixar de receber e-mails de campanha de")} {remetente}.
            </p>
            <form method="post" action={`/api/v1/publico/descadastro/${token}`} className="mt-5">
              <button type="submit" className="w-full rounded-full bg-[#22192e] px-4 py-3 text-sm font-semibold text-white">
                {t("Descadastrar")}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
