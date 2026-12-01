/**
 * O QUE O AGENTE SÓ DIZ A QUEM PAGOU — a lista "só depois do pagamento" da aba Limites, como trava no envio.
 *
 * Medido em produção em 01/12/2026, numa venda de trabalho espiritual: com a regra escrita no roteiro
 * ("não diga que firmou a quem não pagou"), cerca de 10 de 145 conversas sem pagamento ouviram
 * "eu firmei o seu nome no meu altar" ou "deixa esse nó nas minhas mãos". Quem ouve que o trabalho já
 * está feito não tem motivo para pagar. Regra só no texto escorrega; esta é a trava em código.
 *
 * Genérico: cada negócio tem a sua frase de "já está feito" ("seu pedido já foi separado", "sua vaga está
 * garantida"). O dono escreve as frases; o código só confere, sem acento e sem caixa, com borda de palavra.
 */
export function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const escapar = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A primeira frase da lista que o balão diz, ou `null`. Quem pagou passa sempre. */
export function fraseSoDeQuemPagou(body: string, frases: readonly string[], pagou: boolean): string | null {
  if (pagou || frases.length === 0) return null;
  const texto = semAcento(body).replace(/\s+/g, " ");
  for (const frase of frases) {
    const alvo = semAcento(frase).trim().replace(/\s+/g, " ");
    if (alvo === "") continue;
    if (new RegExp(`(^|[^a-z0-9])${escapar(alvo)}($|[^a-z0-9])`).test(texto)) return frase;
  }
  return null;
}

export function ensinoDaFraseSoDeQuemPagou(frase: string): string {
  return (
    `Mensagem não enviada: "${frase}" só pode ser dito a quem já pagou, e esta pessoa ainda não pagou. ` +
    "Reescreva sem dizer nem dar a entender que o trabalho já foi feito, começado ou está nas suas mãos: " +
    "fale dele no futuro, como o que acontece quando ela fechar."
  );
}
