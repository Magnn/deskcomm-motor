/**
 * /c/[org]/sinastria — o quiz "Vocês combinam?", vendido direto na página (migration 0942).
 *
 * A pessoa chega pelo anúncio, responde, vê a prévia calculada (os signos e os elementos), paga pela Stripe e lê
 * "O Código da Conexão" aqui mesmo. Sem WhatsApp e sem área: o resultado abre pelo segredo do pedido, guardado no
 * navegador. O pixel é o do quiz (`config.sinastria_quiz.pixel_id`), separado do pixel do atendimento.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { COR_PADRAO_DA_AREA } from "@/lib/area-do-cliente/config";
import { urlDaMidiaDaArea } from "@/lib/area-do-cliente/midia";
import { dadosDaRetomada } from "@/lib/area-do-cliente/recuperacao-do-quiz";
import { orgDaArea } from "@/lib/area-do-cliente/sessao";
import { PERGUNTAS_DO_QUIZ } from "@/lib/area-do-cliente/sinastria";
import { dicionarioDosQuizzes } from "@/lib/area-do-cliente/textos-dos-quizzes";
import { traduzirNaArea } from "@/lib/i18n/area";
import { baseDoStorage } from "@/lib/branding/logo";
import { idiomaDaArea } from "@/lib/i18n/area-servidor";
import { createAdminClient } from "@/lib/supabase/admin";

import { fontesDaArea } from "../_fonte";
import { depoimentosDoQuiz, outrasLeituras } from "../_outras-leituras";
import { FotoDaGuia } from "../_quiz-pecas";
import { CEU, PAGINA, SERIF, SOBRETITULO_NOTURNO } from "../_tema";
import { QuizDaSinastria } from "./_quiz";
import { textosDoQuiz } from "./_textos";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ org: string }>; searchParams: Promise<{ retomar?: string; k?: string }> };

/** Página de venda: aparece no Google e nas buscas das IAs, com o endereço limpo como oficial (ver `quiz/[tipo]`). */
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { org: slug } = await params;
  const idioma = await idiomaDaArea();
  const title = traduzirNaArea("Vocês combinam? O Código da Conexão", idioma);
  const description = traduzirNaArea("Descubra o que os signos de vocês dois mostram sobre a relação.", idioma);
  return {
    title,
    description,
    alternates: { canonical: `/c/${slug}/sinastria` },
    openGraph: { title, description },
    robots: { index: true, follow: true },
  };
}

export default async function PaginaDoQuiz({ params, searchParams }: Props) {
  const { org: slug } = await params;
  const admin = createAdminClient();
  const org = await orgDaArea(admin, slug);
  const oferta = org?.config.sinastria_quiz;
  if (!org || !oferta?.ativo) notFound();
  const cor = org.config.cor || COR_PADRAO_DA_AREA;
  // O link do e-mail da recuperação (0960): a prévia reabre com o que a pessoa já tinha dado.
  const { retomar, k } = await searchParams;
  const retomada = retomar ? await dadosDaRetomada(admin, org.id, "sinastria", retomar, k) : null;
  const idioma = await idiomaDaArea();
  const tx = textosDoQuiz((texto) => traduzirNaArea(texto, idioma));
  const base = baseDoStorage();
  const fotoDaGuia = urlDaMidiaDaArea(org.config.guia?.foto, base);

  return (
    <main className={`${PAGINA} ${fontesDaArea.variable}`}>
      <section className={`${CEU} px-5 pb-10 pt-12 text-center`}>
        {fotoDaGuia ? (
          <div className="mb-4 flex justify-center">
            <FotoDaGuia url={fotoDaGuia} nome={org.config.guia?.nome} tamanho={96} />
          </div>
        ) : null}
        <p className={SOBRETITULO_NOTURNO}>{org.config.titulo || org.nome}</p>
        <h1 className={`${SERIF} mx-auto mt-3 max-w-xl text-4xl leading-tight text-[#f1e7d0]`}>{tx.titulo}</h1>
        <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-[#c4d3c5]">
          {tx.chamada}
        </p>
        <p className="mx-auto mt-2 max-w-md text-xs text-[#9db5a6]">{tx.tempoDoQuiz}</p>
      </section>
      <QuizDaSinastria
        slug={org.slug}
        cor={cor}
        retomada={retomada}
        precoCents={oferta.preco_cents}
        precosInternacionais={oferta.precos_internacionais ?? []}
        pixelId={oferta.pixel_id ?? null}
        perguntas={PERGUNTAS_DO_QUIZ.map((p) => ({ id: p.id, capitulo: p.capitulo, texto: p.texto, opcoes: [...p.opcoes] }))}
        tx={tx}
        trad={dicionarioDosQuizzes((texto) => traduzirNaArea(texto, idioma))}
        minusculas={idioma !== "de"}
        guia={{ nome: org.config.guia?.nome ?? null, foto: fotoDaGuia }}
        videoMeio={urlDaMidiaDaArea(oferta.video_meio, base)}
        videoPrevia={urlDaMidiaDaArea(oferta.video_previa, base)}
        depoimentos={depoimentosDoQuiz(org.config, "sinastria", base, (texto) => traduzirNaArea(texto, idioma))}
        outras={outrasLeituras(org.config, org.slug, "sinastria", (texto) => traduzirNaArea(texto, idioma))}
      />
      <footer className="px-5 pb-10 text-center text-xs leading-relaxed text-[#9db5a6]">
        {tx.rodape}
      </footer>
    </main>
  );
}
