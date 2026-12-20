/** A descrição que o buscador mostra: frases inteiras até `teto` caracteres; sem frase que caiba, corta com reticências. */
export function descricaoCurta(texto: string, teto = 160): string {
  let saida = "";
  for (const frase of texto.match(/[^.!?]+[.!?]+/g) ?? [texto]) {
    if ((saida + frase).trim().length > teto) break;
    saida += frase;
  }
  return saida.trim() || `${texto.slice(0, teto - 1).trimEnd()}…`;
}
