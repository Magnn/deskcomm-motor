/**
 * OS BOTÕES DE OFERTA do painel da conversa (pedido do dono em 15/12/2026): quem atende escolhe o que vender
 * agora, e a IA escreve a mensagem que desperta o desejo por aquilo, a partir do que ESTA pessoa contou. O texto
 * vai para a caixa de revisão (`ai_reply_drafts`), nunca direto para a cliente: decisão do dono — a atendente
 * lê, ajusta e envia.
 *
 * A lista sai da MESMA tabela de preço do agente que escreve (`pricing`): o produto principal (os nomes dos
 * links de venda, ao valor de venda) e as cobranças avulsas (pergunta nova, sinastria, acompanhamento…). O
 * preço da mensagem nunca vem do navegador: a rota acha a oferta pelo nome nesta lista.
 */
import type pg from "pg";

import type { PricingConfig } from "@/lib/preco/tipos";

export interface OfertaDoPainel {
  nome: string;
  preco_cents: number;
  /** Quando oferecer, nas palavras de quem configurou (`extras[].when`). */
  quando: string | null;
  tipo: "produto" | "extra";
}

const chave = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function ofertasDaTabela(pricing: PricingConfig | null | undefined): OfertaDoPainel[] {
  if (!pricing?.enabled) return [];
  const vistas = new Set<string>();
  const lista: OfertaDoPainel[] = [];
  const pega = (o: OfertaDoPainel) => {
    const k = chave(o.nome);
    if (!k || vistas.has(k)) return;
    vistas.add(k);
    lista.push(o);
  };
  for (const l of pricing.list_product_links ?? []) pega({ nome: l.name, preco_cents: pricing.list_price_cents, quando: null, tipo: "produto" });
  for (const e of pricing.extras ?? []) pega({ nome: e.name, preco_cents: e.price_cents, quando: e.when, tipo: "extra" });
  return lista;
}

export function acharOferta(pricing: PricingConfig | null | undefined, nome: string): OfertaDoPainel | null {
  return ofertasDaTabela(pricing).find((o) => chave(o.nome) === chave(nome)) ?? null;
}

const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;

/** O pedido de quem atende, como a IA o recebe no fim da abertura do turno. */
export function diretivaDaOferta(o: OfertaDoPainel): string {
  return [
    `Quem atende escolheu oferecer AGORA: ${o.nome}, por ${reais(o.preco_cents)}.`,
    o.quando ? `Para quem é: ${o.quando}` : "",
    "Escreva a próxima mensagem para esta pessoa despertando o desejo por essa oferta:",
    "- comece pelo que ELA contou nesta conversa (a dor, o medo, o desejo, as pessoas e as palavras dela);",
    "- mostre o que muda para ela com essa oferta, de forma concreta e sem prometer resultado garantido;",
    `- diga o valor exato de ${reais(o.preco_cents)}, sem desconto que não esteja na tabela;`,
    "- termine com uma pergunta curta que convide a seguir. Não mande chave Pix nem link nesta mensagem.",
    "Esta mensagem vai para revisão de quem atende antes de sair.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Quando cada oferta foi dita por nós a esta pessoa pela última vez (pelo nome, sem acento). */
export async function ultimaVezOfertada(
  pool: pg.Pool,
  orgId: string,
  contactId: string,
  nomes: readonly string[],
): Promise<Map<string, string>> {
  if (nomes.length === 0) return new Map();
  const { rows } = await pool.query<{ nome: string; quando: Date }>(
    `select n.nome, max(m.created_at) as quando
       from unnest($3::text[]) as n(nome)
       join conversations c on c.organization_id = $1 and c.contact_id = $2
       join messages m on m.organization_id = c.organization_id and m.conversation_id = c.id
        and m.direction = 'outbound' and m.created_at > now() - interval '120 days'
        and translate(lower(m.body), $4, $5) like '%' || translate(lower(n.nome), $4, $5) || '%'
      group by n.nome`,
    // Sem a extensão unaccent (não é garantida no self-host): o `translate` tira os acentos do português.
    [orgId, contactId, nomes, "áàâãäéèêëíìîïóòôõöúùûüç", "aaaaaeeeeiiiiooooouuuuc"],
  );
  return new Map(rows.map((r) => [r.nome, new Date(r.quando).toISOString()]));
}
