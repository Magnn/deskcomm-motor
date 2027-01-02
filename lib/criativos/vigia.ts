/**
 * A VIGIA DE CONCORRENTES (01/01/2027): as marcas que a organização acompanha e os anúncios delas que alguém enviou,
 * com a estrutura lida (`concorrente.ts`) e as datas em que foram vistos no ar.
 *
 * Nada aqui busca anúncio: a Meta proíbe coleta automática sem permissão escrita. Uma vez por semana o sistema lembra,
 * a pessoa abre a Biblioteca pelo botão e diz o que continua no ar. Muito tempo no ar é indício, nunca prova de venda.
 */
import { z } from "zod";

import type { createAdminClient } from "@/lib/supabase/admin";

import type { Dissecacao, Moldura, ResultadoDoConcorrente } from "./concorrente";

type Admin = ReturnType<typeof createAdminClient>;

const DIA = 86_400_000;
/** Seis, e não sete: quem olhou na segunda à tarde tem de ser lembrado na segunda seguinte de manhã. */
const DIAS_ENTRE_OLHADAS = 6;
/** A partir daqui o anúncio ganha destaque: quem paga 30 dias pelo mesmo anúncio tem algum motivo. */
export const DIAS_DE_DESTAQUE = 30;
export const TETO_DE_MARCAS = 30;

export interface AnuncioVigiado {
  id: string;
  biblioteca_id: string | null;
  dissecacao: Dissecacao;
  riscos: ResultadoDoConcorrente["riscos"];
  /** AAAA-MM-DD, como a Biblioteca mostra. */
  no_ar_desde: string | null;
  visto_em: string;
  saiu_em: string | null;
}
export interface MarcaVigiada {
  id: string;
  nome: string;
  pagina_id: string | null;
  olhado_em: string | null;
  anuncios: AnuncioVigiado[];
}

const HOST_DO_FACEBOOK = /^([a-z-]+\.)?facebook\.com$/;

/** O número da página no link da Biblioteca (`view_all_page_id`). Só ele é guardado, nunca o link. Pura. */
export function paginaDoLink(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  const id = url.searchParams.get("view_all_page_id") ?? "";
  return HOST_DO_FACEBOOK.test(url.hostname) && /^\d{5,30}$/.test(id) ? id : null;
}

export const marcaSchema = z.object({
  nome: z.string().trim().min(1, "Diga o nome da marca.").max(80, "O nome passa de 80 letras."),
  link: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .refine((v) => !v || paginaDoLink(v) !== null, "Esse link não é da página da marca na Biblioteca de Anúncios. Deixe em branco para procurar pelo nome."),
});

/** O link da Biblioteca para a marca: a página dela, ou a busca pelo nome. Pura. */
export function linkDaMarca(m: Pick<MarcaVigiada, "nome" | "pagina_id">): string {
  const q = new URLSearchParams({ active_status: "active", ad_type: "all", country: "BR", media_type: "all" });
  if (m.pagina_id) {
    q.set("search_type", "page");
    q.set("view_all_page_id", m.pagina_id);
  } else {
    q.set("search_type", "keyword_unordered");
    q.set("q", m.nome);
  }
  return `https://www.facebook.com/ads/library/?${q}`;
}

export const linkDoAnuncio = (bibliotecaId: string): string => `https://www.facebook.com/ads/library/?id=${bibliotecaId}`;

/** Dias no ar CONFIRMADOS: do início até a última vez que alguém o viu, e não até hoje. Pura. */
export function diasNoAr(a: Pick<AnuncioVigiado, "no_ar_desde" | "visto_em">): number | null {
  if (!a.no_ar_desde) return null;
  // Sem o "Z": conta no fuso de quem olha, senão à noite no Brasil sobra um dia.
  return Math.max(0, Math.floor((Date.parse(a.visto_em) - Date.parse(`${a.no_ar_desde}T00:00:00`)) / DIA));
}

const passou = (quando: string | null, agora: Date): boolean => !quando || agora.getTime() - Date.parse(quando) >= DIAS_ENTRE_OLHADAS * DIA;

/** O anúncio espera resposta ("continua no ar?" ou "saiu?"). Pura. */
export const esperaResposta = (a: Pick<AnuncioVigiado, "visto_em" | "saiu_em">, agora: Date): boolean => !a.saiu_em && passou(a.visto_em, agora);

/** A marca está na hora de ser olhada: ninguém a olhou na semana, ou sobrou anúncio sem resposta. Pura. */
export function horaDeOlhar(m: Pick<MarcaVigiada, "olhado_em"> & { anuncios: Pick<AnuncioVigiado, "visto_em" | "saiu_em">[] }, agora: Date): boolean {
  return passou(m.olhado_em, agora) || m.anuncios.some((a) => esperaResposta(a, agora));
}

/** As marcas da organização (ou de todas, para o lembrete), cada uma com os anúncios: no ar primeiro, mais antigos antes. */
export async function lerVigia(admin: Admin, organizationId: string): Promise<MarcaVigiada[]> {
  const { data, error } = await admin
    .from("concorrentes")
    .select("id, nome, pagina_id, olhado_em, anuncios:concorrente_anuncios(id, biblioteca_id, dissecacao, riscos, no_ar_desde, visto_em, saiu_em)")
    .eq("organization_id", organizationId)
    .order("nome")
    .limit(TETO_DE_MARCAS);
  if (error) throw new Error(error.message);
  return (data as unknown as MarcaVigiada[]).map((m) => ({
    ...m,
    anuncios: m.anuncios.toSorted((a, b) => Number(!!a.saiu_em) - Number(!!b.saiu_em) || (diasNoAr(b) ?? -1) - (diasNoAr(a) ?? -1)),
  }));
}

/** Guarda a leitura na marca. O mesmo anúncio enviado de novo conta como visto outra vez, sem duplicar. */
export async function guardarAnuncio(
  admin: Admin,
  e: { organizationId: string; concorrenteId: string; resultado: ResultadoDoConcorrente; moldura: Moldura; agora: Date },
): Promise<void> {
  const agora = e.agora.toISOString();
  const linha = {
    organization_id: e.organizationId,
    concorrente_id: e.concorrenteId,
    biblioteca_id: e.moldura.biblioteca_id,
    dissecacao: e.resultado.dissecacao,
    riscos: e.resultado.riscos,
    visto_em: agora,
    saiu_em: null,
    // Sem data neste print, a que já estava guardada fica.
    ...(e.moldura.no_ar_desde ? { no_ar_desde: e.moldura.no_ar_desde } : {}),
  };
  const { error } = await admin.from("concorrente_anuncios").upsert(linha, { onConflict: "organization_id,concorrente_id,biblioteca_id" });
  if (error) throw new Error(error.message);
  await marcarOlhada(admin, e.organizationId, e.concorrenteId, e.agora);
}

/** Devolve se a marca existe nesta organização. */
export async function marcarOlhada(admin: Admin, organizationId: string, concorrenteId: string, agora: Date): Promise<boolean> {
  const { data, error } = await admin
    .from("concorrentes")
    .update({ olhado_em: agora.toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", concorrenteId)
    .select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}
