/**
 * As etiquetas do contato como quem atende as lê, e não como a máquina as grava.
 *
 * A compra aprovada marca o contato com chaves de sistema: `pago`, `cliente`, `produto:<slug>`,
 * `<slug>-pago`, `extra:<nome>` e `compra:<id do comprovante>` (a chave de idempotência — ver
 * `lib/pagamentos/compra-cakto.ts` e `aviso-de-pagamento-da-stripe.ts`). Mostradas cruas, lado a
 * lado, viravam uma parede de códigos: a atendente procurava "o que ela comprou" no meio de
 * `compra:manual-comprovante-E6074…`. Aqui elas viram quatro perguntas: é cliente? comprou o quê?
 * levou algum extra? que etiquetas a equipe pôs? — e o resto fica guardado como "técnico".
 *
 * Só leitura: nenhuma etiqueta muda, e o editor de tags continua mostrando todas.
 */
export interface EtiquetasDoPainel {
  /** Pagou alguma coisa: `pago`, `cliente` ou qualquer `extra:` (a mesma régua de `oferta-da-vez.ts`). */
  ehCliente: boolean;
  /** Produtos principais comprados, pelo nome legível, sem repetir. */
  produtos: string[];
  /** Cobranças avulsas pagas (`extra:<nome>`). */
  extras: string[];
  /** Etiquetas postas pela equipe ou por automações, que não são de sistema. */
  livres: string[];
  /** Chaves de sistema escondidas por padrão (comprovantes, `pago`, `<slug>-pago`…). */
  tecnicas: string[];
  /** Quantos comprovantes (`compra:`) estão registrados. */
  comprovantes: number;
}

const MARCAS_DE_SISTEMA = new Set(["pago", "cliente"]);

/**
 * `abertura-do-coracao` → "Abertura do coração". O slug perdeu acento ao virar chave; os finais mais
 * comuns do português (-ção, -ções) e as palavras curtas que mudam de sentido sem acento são
 * devolvidos. shortcut: heurística de acento; se o catálogo passar a expor slug → nome, ler de lá.
 */
export function nomeLegivel(slug: string): string {
  const PALAVRAS: Record<string, string> = { so: "só", mes: "mês", lacos: "laços", voce: "você", tres: "três", maos: "mãos" };
  const texto = slug
    .replace(/[-_]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((p) => PALAVRAS[p] ?? p.replace(/coes$/, "ções").replace(/cao$/, "ção").replace(/oes$/, "ões"))
    .join(" ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function etiquetasDoPainel(tags: readonly string[]): EtiquetasDoPainel {
  const produtos = new Set<string>();
  const extras = new Set<string>();
  const livres: string[] = [];
  const tecnicas: string[] = [];
  const slugsDeProduto = new Set(tags.filter((t) => t.startsWith("produto:")).map((t) => t.slice("produto:".length)));
  let comprovantes = 0;

  for (const tag of tags) {
    if (tag.startsWith("produto:")) produtos.add(nomeLegivel(tag.slice("produto:".length)));
    else if (tag.startsWith("extra:")) extras.add(nomeLegivel(tag.slice("extra:".length)));
    else if (tag.startsWith("compra:")) {
      comprovantes++;
      tecnicas.push(tag);
    } else if (MARCAS_DE_SISTEMA.has(tag) || (tag.endsWith("-pago") && slugsDeProduto.has(tag.slice(0, -"-pago".length)))) {
      // `<slug>-pago` repete o `produto:<slug>`: já aparece como produto comprado.
      tecnicas.push(tag);
    } else livres.push(tag);
  }

  return {
    ehCliente: tags.includes("pago") || tags.includes("cliente") || extras.size > 0,
    produtos: [...produtos],
    extras: [...extras],
    livres,
    tecnicas,
    comprovantes,
  };
}
