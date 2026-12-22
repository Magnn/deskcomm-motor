/**
 * /c/<org>/conversa — a porta do anúncio que leva direto ao chat do app (22/12/2026). Quem chega sem sessão vê o
 * chat da guia, já pronto para escrever, sem login nem WhatsApp; a primeira mensagem cria a ficha e a sessão
 * (`app/api/v1/area/publica/[org]/conversa`). Abrir a página não cria nada. Quem já tem sessão vai para o chat da área.
 *
 * O clique do anúncio (`fbclid`, `utm_*`, `_fbc`, `_fbp`) vai junto da primeira mensagem, e `frase=` deixa o texto do
 * anúncio pronto no campo, como o texto pronto do WhatsApp.
 */
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { numeroDaArea } from "@/lib/area-do-cliente/chat";
import { COR_PADRAO_DA_AREA } from "@/lib/area-do-cliente/config";
import { cliqueDaQuery } from "@/lib/area-do-cliente/entrada-pelo-anuncio";
import { urlDaMidiaDaArea } from "@/lib/area-do-cliente/midia";
import { nomeDoCookieDaArea, orgDaArea, sessaoDoCookie } from "@/lib/area-do-cliente/sessao";
import { caminhoPublicoDaArea } from "@/lib/area-do-cliente/vocabulario";
import { appDoGoogleDaArea } from "@/lib/area-do-cliente/google";
import { baseDoStorage } from "@/lib/branding/logo";
import { lerCredencial } from "@/lib/plataformas-de-anuncio/credenciais";
import { env } from "@/lib/env";
import { tagDaArea, traduzirNaArea } from "@/lib/i18n/area";
import { idiomaDaArea } from "@/lib/i18n/area-servidor";
import { createAdminClient } from "@/lib/supabase/admin";

import { ChatDaArea } from "../_chat";
import { fontesDaArea } from "../_fonte";
import { PAGINA } from "../_tema";
import { textosDoChat, textosDoNavegador } from "../_textos";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ConversaPeloAnuncio({ params, searchParams }: Props) {
  const { org: slug } = await params;
  const query = await searchParams;
  const admin = createAdminClient();
  const org = await orgDaArea(admin, slug);
  if (!org) notFound();
  const jar = await cookies();
  const sessao = await sessaoDoCookie(admin, org, jar.get(nomeDoCookieDaArea(org.slug))?.value);
  const area = caminhoPublicoDaArea(org.slug, org.config.apelido);
  if (sessao) redirect(`${area}?aba=conversa`);

  const idioma = await idiomaDaArea();
  const t = (texto: string) => traduzirNaArea(texto, idioma);
  const titulo = org.config.titulo || org.nome;
  const frase = typeof query.frase === "string" ? query.frase.trim().slice(0, 300) : "";
  const podeEscrever = (await numeroDaArea(admin, org.id)) !== null;
  // O pixel do site (o conjunto da tela de Conversões): só o id vai para a página, nunca o token.
  const credencial = await lerCredencial(admin, org.id, "meta_ads").catch(() => null);
  const pixel = credencial?.ok ? credencial.credencial.datasetId : null;

  return (
    <main className={`${fontesDaArea.variable} ${PAGINA}`}>
      <ChatDaArea
        slug={org.slug}
        inicial={[]}
        podeEscrever={podeEscrever}
        guia={{ foto: urlDaMidiaDaArea(org.config.guia?.foto, baseDoStorage()), nome: org.config.guia?.nome ?? null }}
        empresa={titulo}
        idioma={tagDaArea(idioma)}
        fuso={org.fuso}
        tc={textosDoChat(t)}
        sugestoes={frase ? [] : [t("Me ajuda a entender o meu momento"), t("Quero fazer uma pergunta às cartas"), t("Como está a minha energia no amor?")]}
        guardarAcesso={{ tx: textosDoNavegador(t), cor: org.config.cor || COR_PADRAO_DA_AREA, google: appDoGoogleDaArea(env) !== null }}
        peloAnuncio={{ clique: cliqueDaQuery(query), pixel, ...(frase ? { frase } : {}) }}
      />
    </main>
  );
}
