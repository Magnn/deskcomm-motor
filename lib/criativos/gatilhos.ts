/**
 * OS GATILHOS DO ESTÚDIO — o mecanismo de persuasão de cada ângulo, com nome, para a conta aprender qual vende.
 *
 * Até 18/12/2026 o modelo usava gatilhos sem dizer quais: um ângulo vencia e ninguém sabia por quê. Agora cada ângulo e
 * cada variação declara o gatilho principal (`gatilho`), e o aprendizado do laboratório guarda o gatilho junto da receita.
 * Vale para qualquer mercado: o gatilho é a forma, o conteúdo vem das falas dos clientes e do que já vendeu.
 *
 * Cada um traz o LIMITE: persuasão que mente, assusta ou aponta um atributo pessoal derruba a conta na Meta e queima a
 * confiança no atendimento — o anúncio promete exatamente o que o atendimento entrega. Puro.
 */
export const GATILHOS = [
  { id: "curiosidade", nome: "Curiosidade (lacuna aberta)", como: "abre uma pergunta que só se fecha conversando", limite: "a resposta existe de verdade no atendimento; nada de mistério vazio" },
  { id: "especificidade", nome: "Especificidade", como: "número, detalhe concreto, cena exata do dia a dia", limite: "número real; nada de estatística inventada" },
  { id: "identidade", nome: "Identidade (palavra-chave de quem é)", como: "\"pra mulher que…\", \"pra quem…\": a pessoa se reconhece na primeira linha", limite: "descreve situação, nunca atributo pessoal (Meta proíbe \"você está solteira?\", \"você tem dívidas?\")" },
  { id: "dor_nomeada", nome: "Dor nomeada com as palavras dela", como: "a frase que o cliente usa para o problema, quase literal", limite: "sem expor nem culpar a pessoa; inspira, não cita cliente" },
  { id: "desejo_futuro", nome: "Desejo (futuro concreto)", como: "a cena de quando o problema passou, no presente, sentida", limite: "sem prometer resultado garantido nem prazo" },
  { id: "gancho_de_desejo", nome: "Gancho de desejo (resultado + personagem)", como: "abre pelo RESULTADO que ela quer em segredo, preso a uma personagem com quem se identifica (ela mesma, quem vende, \"uma mulher que…\"), e promete o caminho, não um segredo: \"como saber, em 3 cartas, se ele ainda pensa em você\" em vez de \"3 sinais de que…\"", limite: "a personagem nunca finge ser cliente real; o resultado é o que o produto entrega (resposta, clareza, plano), nunca o desfecho garantido nem prazo" },
  { id: "reciprocidade", nome: "Reciprocidade", como: "algo de valor primeiro e de graça (a primeira leitura, um diagnóstico)", limite: "o grátis é grátis mesmo, sem pegadinha" },
  { id: "prova_social", nome: "Prova social", como: "quantas pessoas, o que costuma acontecer com quem passou pelo mesmo", limite: "número real; depoimento só com autorização; nada de \"milhares\" sem base" },
  { id: "autoridade", nome: "Autoridade", como: "anos de experiência, método, de onde vem o saber", limite: "só o que é verdade e verificável" },
  { id: "inimigo_comum", nome: "Inimigo comum", como: "o culpado de fora (a inveja, a energia pesada, o sistema), não a pessoa", limite: "não ataca pessoa nem grupo real" },
  { id: "mecanismo_unico", nome: "Mecanismo único", como: "o PORQUÊ deste jeito funcionar diferente do que ela já tentou", limite: "o mecanismo existe no produto; nada de ciência inventada" },
  { id: "quebra_de_padrao", nome: "Quebra de padrão", como: "primeira frase inesperada que para o polegar", limite: "sem choque, sem conteúdo sensacionalista ou chocante" },
  { id: "permissao", nome: "Permissão / validação", como: "\"não é fraqueza sua\", \"faz sentido você sentir isso\"", limite: "acolhe sem diagnosticar condição de saúde" },
  { id: "pequeno_passo", nome: "Pequeno compromisso", como: "um passo mínimo e sem risco (\"me manda só o seu nome\")", limite: "o passo é mesmo pequeno; o preço aparece no atendimento" },
  { id: "aversao_a_perda", nome: "Aversão à perda (custo de esperar)", como: "o que continua igual se nada mudar", limite: "sem medo, ameaça ou urgência falsa" },
  { id: "escassez_honesta", nome: "Escassez honesta", como: "limite real (vagas do dia, agenda, data do ciclo)", limite: "só limite que existe; nunca contador falso" },
  { id: "contraste", nome: "Contraste / âncora", como: "o que custaria por aí × o que custa aqui, ou o antes × depois", limite: "comparação verdadeira; sem antes/depois de corpo" },
  { id: "historia", nome: "História (narrativa curta)", como: "uma cena com começo, virada e saída em 3 a 5 linhas", limite: "história plausível, sem fingir ser cliente real" },
  { id: "pertencimento", nome: "Pertencimento", como: "\"as mulheres que já passaram por isso…\", comunidade", limite: "sem apontar grupo protegido como alvo" },
] as const;

export type IdDoGatilho = (typeof GATILHOS)[number]["id"];
export const IDS_DOS_GATILHOS = GATILHOS.map((g) => g.id) as [IdDoGatilho, ...IdDoGatilho[]];

export const nomeDoGatilho = (id: string): string => GATILHOS.find((g) => g.id === id)?.nome ?? id;

/** A lista como o modelo lê: id, como usar e o limite. */
export function gatilhosParaOPrompt(): string {
  return GATILHOS.map((g) => `- ${g.id} — ${g.nome}: ${g.como}. LIMITE: ${g.limite}.`).join("\n");
}
