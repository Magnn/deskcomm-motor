/**
 * DE ONDE A PESSOA VEIO e QUANTOS ANOS ELA TEM, para o cartão do contato no painel da conversa.
 *
 * Lê o que a entrada já guardou em `contacts.source_metadata` (nada aqui chama a plataforma):
 *  - clique no anúncio de WhatsApp: `ad_raw` traz o link do anúncio (instagram.com ou fb.me), o app de
 *    origem no transporte por QR (`sourceApp`) e o formato (vídeo ou imagem). A POSIÇÃO (feed, story,
 *    reels) a Meta não manda por pessoa nesse caminho: fica `null`, nunca um palpite;
 *  - lead do site: os UTM. `utm_placement` (o `{{placement}}` da Meta, ex. `Instagram_Stories`) dá a
 *    rede E a posição exatas; `utm_source` ig/fb dá só a rede.
 *
 * Pura.
 */

export interface OrigemDoContato {
  /** Por onde entrou: anúncio de WhatsApp, site, quiz, WhatsApp direto, rede social ou cadastro manual. */
  canal: "anuncio" | "site" | "quiz" | "whatsapp" | "social" | "manual" | "outro";
  rede: "Instagram" | "Facebook" | "Messenger" | "Audience Network" | null;
  /** Feed, Stories, Reels… só quando a plataforma disse. */
  posicao: string | null;
  formato: "video" | "imagem" | null;
  /** O título do anúncio como a pessoa viu (anúncio de WhatsApp). */
  titulo: string | null;
}

type Bruto = Record<string, unknown>;
const obj = (v: unknown): Bruto | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Bruto) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

const REDES: Record<string, OrigemDoContato["rede"]> = {
  instagram: "Instagram",
  ig: "Instagram",
  facebook: "Facebook",
  fb: "Facebook",
  messenger: "Messenger",
  audience: "Audience Network",
  an: "Audience Network",
};

/** As palavras do `{{placement}}` da Meta que não dizem a posição. */
const SEM_POSICAO = new Set(["mobile", "desktop"]);

function lerPlacement(placement: string): { rede: OrigemDoContato["rede"]; posicao: string | null } {
  const [primeira = "", ...resto] = placement.split(/[_\s]+/).filter(Boolean);
  const posicao = resto.filter((p) => !SEM_POSICAO.has(p.toLowerCase())).join(" ");
  return { rede: REDES[primeira.toLowerCase()] ?? null, posicao: posicao || null };
}

function redeDoLink(url: string | null): OrigemDoContato["rede"] {
  if (!url) return null;
  if (/instagram\.com/i.test(url)) return "Instagram";
  if (/(fb\.me|facebook\.com|fb\.com)/i.test(url)) return "Facebook";
  return null;
}

function formato(v: string | null): OrigemDoContato["formato"] {
  const f = v?.toLowerCase();
  return f === "video" ? "video" : f === "image" ? "imagem" : null;
}

export function origemDoContato(source: string | null, sourceMetadata: unknown): OrigemDoContato {
  const meta = obj(sourceMetadata) ?? {};
  const ad = obj(meta.ad_raw);
  const placement = str(meta.utm_placement);
  const doPlacement = placement ? lerPlacement(placement) : { rede: null, posicao: null };

  if (ad || str(meta.ad_source_id) || str(meta.ad_id)) {
    const rede =
      redeDoLink(str(ad?.source_url) ?? str(ad?.sourceUrl) ?? str(meta.ad_source_url)) ??
      REDES[str(ad?.sourceApp)?.toLowerCase() ?? ""] ??
      null;
    return {
      canal: "anuncio",
      rede: rede ?? doPlacement.rede,
      posicao: doPlacement.posicao,
      formato: formato(str(ad?.media_type) ?? str(ad?.mediaType)),
      titulo: str(meta.ad_title) ?? str(ad?.headline) ?? str(ad?.title),
    };
  }

  const origem = str(meta.origem);
  const canal: OrigemDoContato["canal"] =
    origem === "quiz" ? "quiz"
    : origem === "site" || source === "site" ? "site"
    : source === "whatsapp" ? "whatsapp"
    : source === "social" ? "social"
    : source === "manual" ? "manual"
    : "outro";
  return {
    canal,
    rede: doPlacement.rede ?? REDES[str(meta.utm_source)?.toLowerCase() ?? ""] ?? null,
    posicao: doPlacement.posicao,
    formato: null,
    titulo: null,
  };
}

/** O id do anúncio para buscar os nomes: o do clique de WhatsApp, ou o `utm_term` numérico do site. */
export function idDoAnuncio(sourceMetadata: unknown): string | null {
  const meta = obj(sourceMetadata) ?? {};
  const doClique = str(meta.ad_id);
  if (doClique) return doClique;
  const termo = str(meta.utm_term);
  return termo && /^\d{6,25}$/.test(termo) ? termo : null;
}

/** Idade completa em `agora`, a partir de `YYYY-MM-DD`. `null` sem data ou com data impossível. */
export function idadeEm(nascimento: string | null, agora: Date): number | null {
  const m = nascimento ? /^(\d{4})-(\d{2})-(\d{2})/.exec(nascimento) : null;
  if (!m) return null;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let idade = agora.getFullYear() - ano;
  if (agora.getMonth() + 1 < mes || (agora.getMonth() + 1 === mes && agora.getDate() < dia)) idade -= 1;
  return idade >= 0 && idade < 120 ? idade : null;
}
