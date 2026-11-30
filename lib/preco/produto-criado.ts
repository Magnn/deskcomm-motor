/**
 * O PRODUTO QUE A AGENTE CRIA NA CONVERSA (`criar_produto`). Decisão do dono, 30/11/2026: quando a cliente pede ou
 * precisa de algo que nem o catálogo nem as cobranças à parte cobrem, a agente cria o produto e vende na hora, desde
 * que o preço seja um dos valores que a casa já pratica e a entrega aconteça na própria conversa. O produto entra nas
 * cobranças à parte marcado `created_by_agent`, e o dono recebe um aviso na Central para revisar, mudar ou desligar.
 *
 * Esta é a regra, toda aqui e sem I/O: o que o modelo pode pedir, quais preços valem e quando a criação é recusada.
 * Cada recusa volta como ENSINO em português, para o modelo se corrigir no mesmo turno. Pura.
 */
import { z } from "zod";

import type { CatalogoConfig } from "@/lib/catalogo/tipos";
import { chaveDoProduto } from "@/lib/venda/meta-do-mes";

import { MAX_EXTRAS, reais, type Extra, type PricingConfig } from "./tipos";

/** Quantos produtos criados pela agente podem existir ao mesmo tempo: o bloco de cobranças vai inteiro em todo turno. */
export const MAX_PRODUTOS_CRIADOS = 15;

export const entradaDoProdutoCriadoSchema = z.strictObject({
  nome: z.string().trim().min(3).max(60),
  o_que_e: z.string().trim().min(10).max(200),
  quando_oferecer: z.string().trim().min(10).max(300),
  como_entregar: z.string().trim().min(20).max(380),
  preco_cents: z.number().int().positive(),
  palavras_dela: z.array(z.string().trim().min(2).max(40)).max(8).optional(),
});

/** Os valores que a casa já pratica e que um produto criado pode ter: cobranças à parte, catálogo e o trabalho, até ele. */
export function precosDaTabela(pricing: Pick<PricingConfig, "list_price_cents" | "extras">, catalogo: CatalogoConfig | null | undefined): number[] {
  const teto = pricing.list_price_cents;
  const todos = [teto, ...(pricing.extras ?? []).map((e) => e.price_cents), ...(catalogo?.produtos ?? []).map((p) => p.preco_cents)];
  return [...new Set(todos.filter((c) => c > 0 && c <= teto))].sort((a, b) => a - b);
}

export type ResultadoDoProdutoCriado = { ok: true; extra: Extra } | { ok: false; ensino: string };

export function produtoCriado(
  entrada: unknown,
  pricing: Pick<PricingConfig, "list_price_cents" | "extras">,
  catalogo: CatalogoConfig | null | undefined,
): ResultadoDoProdutoCriado {
  const lido = entradaDoProdutoCriadoSchema.safeParse(entrada);
  if (!lido.success) {
    return {
      ok: false,
      ensino:
        "Faltou ou sobrou campo em criar_produto. Mande só: nome (3 a 60 letras), o_que_e (o que ela recebe, em uma frase), " +
        "quando_oferecer (a situação dela que pede este produto), como_entregar (o passo a passo da entrega aqui na conversa), " +
        "preco_cents (um valor da tabela) e, se quiser, palavras_dela (até 8 palavras que ela usa para este assunto).",
    };
  }
  const e = lido.data;
  const extras = pricing.extras ?? [];
  const chave = chaveDoProduto(e.nome);
  const existente = [...extras.map((x) => x.name), ...(catalogo?.produtos ?? []).map((p) => p.nome)].find((n) => chaveDoProduto(n) === chave);
  if (existente !== undefined) {
    return { ok: false, ensino: `Já existe *${existente}*. Não crie de novo: ofereça esse, pelo valor que está no bloco.` };
  }
  const tabela = precosDaTabela(pricing, catalogo);
  if (!tabela.includes(e.preco_cents)) {
    return {
      ok: false,
      ensino: `${reais(e.preco_cents)} não é um valor da tabela. Escolha um destes, o que for justo para o que ela recebe: ${tabela.map(reais).join(", ")}.`,
    };
  }
  if (extras.filter((x) => x.created_by_agent === true).length >= MAX_PRODUTOS_CRIADOS || extras.length >= MAX_EXTRAS) {
    return { ok: false, ensino: "Não dá para criar mais produtos agora. Ofereça o que mais encaixa entre os que já existem." };
  }
  return {
    ok: true,
    extra: {
      name: e.nome,
      price_cents: e.preco_cents,
      when: e.quando_oferecer,
      delivery: `${e.o_que_e} Como entregar: ${e.como_entregar}`,
      ...(e.palavras_dela && e.palavras_dela.length > 0 ? { themes: e.palavras_dela } : {}),
      created_by_agent: true,
    },
  };
}
