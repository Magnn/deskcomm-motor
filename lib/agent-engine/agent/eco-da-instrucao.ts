/**
 * A INSTRUÇÃO INTERNA NÃO VAI À PESSOA. Medido em 02/12/2026: depois de três recusas seguidas no mesmo turno, a agente
 * mandou ao cliente a paráfrase da recusa — "Para cobrar, mande o link do trabalho no valor certo. Prefiro usar o link
 * oficial: aqui vai ele." Fala dirigida a quem atende (como cobrar, a marca, o bloco, o sistema) nunca é fala ao
 * cliente. Pura.
 */
// Medido contra 30 dias de falas da agente (02/12/2026): só as duas que vazaram casam; "pra cobrar dívida", "a marca do
// que você viveu", "link oficial" e "reescrever" aparecem em fala legítima e ficaram de fora.
const ECO = [
  /\b(?:para|pra)\s+cobrar\s*,?\s*(?:mande|escreva|use)\b/,
  /\b(?:escreve|escreva|mande|use)\s+a\s+marca\b/,
  /\bmande\s+o\s+link\s+do\s+trabalho\s+no\s+valor\b/,
  /\bo\s+sistema\s+(?:troca|manda|envia|anexa)\b/,
  /\bbloco\s+(?:do\s+turno|de\s+preco|cobranca)/,
  /\benvio\s+recusado\b/,
];

export const RECUSA_DO_ECO_DA_INSTRUCAO =
  "Envio recusado: a mensagem repete uma instrução interna (como cobrar, link oficial, marca, sistema). Isso nunca vai " +
  "à pessoa. Escreva só a fala para ela e, se for cobrar, a marca ou o link sozinhos no balão, sem explicar o que são.";

export function ecoaInstrucaoInterna(corpo: string): boolean {
  // O link e a marca em si são a cobrança: saem da conferência.
  const t = corpo
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\[\[[^\]]*\]\]/g, " ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  return ECO.some((r) => r.test(t));
}
