/**
 * QUAL PRODUTO UMA COBRANÇA DE VALOR X COBRA, quando mais de um produto custa X.
 *
 * Medido em 28/12/2026: a agente emitiu o boleto do *Limpeza e Proteção* (R$ 130) e o da *Oração dos Sonhos*
 * (R$ 35). O boleto escolhia o produto pelo valor — o primeiro avulso de mesmo preço —, e a receita entrou como
 * *Liberdade dos Vícios* e *Abrindo o Coração*. A agente entregou o trabalho errado e voltou a cobrar os dois boletos
 * já pagos. O preço não diz o produto: o nome dito na conversa diz.
 *
 * Regra: entre os candidatos do valor, vence o que a própria resposta nomeia; sem isso, o que a mensagem nossa mais
 * nova nomeia. Na mesma fala, o nome que aparece por último. `null` = ninguém foi nomeado (quem chama decide). Pura.
 */
export interface CandidatoDoValor {
  /** Nomes pelos quais a conversa chama o produto. */
  nomes: readonly string[];
}

const normal = (t: string): string =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export function produtoNomeadoDoValor<C extends CandidatoDoValor>(
  candidatos: readonly C[],
  corpo: string,
  mensagens: readonly { direction: string; body?: string | null }[],
): C | null {
  if (candidatos.length === 0) return null;
  const falas = [corpo, ...[...mensagens].reverse().filter((m) => m.direction === "outbound").map((m) => m.body ?? "")];
  for (const fala of falas) {
    const f = normal(fala);
    let melhor: { c: C; pos: number } | null = null;
    for (const c of candidatos) {
      for (const nome of c.nomes) {
        const n = normal(nome);
        if (n.length < 4) continue;
        const pos = f.lastIndexOf(n);
        if (pos >= 0 && (melhor === null || pos > melhor.pos)) melhor = { c, pos };
      }
    }
    if (melhor !== null) return melhor.c;
  }
  return null;
}
