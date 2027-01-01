/**
 * O BLOCO DA LEITURA — o que a agente lê sobre a carta revelada NESTE turno.
 *
 * Vai no fim do prompt do turno, mesmo lugar do bloco de preço e do guia de
 * entrega (prefixo estável intacto pro cache). Só existe quando `passoDaLeitura`
 * (código, não o modelo) decidiu que HÁ uma carta pra revelar ou que as 3 já
 * saíram e é hora da causa raiz.
 *
 * Um molde por vez, como o de preço: a carta seguinte NÃO aparece no prompt
 * antes da hora, então não há como o modelo "espiar" e revelar fora de ordem.
 */
import { MARCA_DA_RAIZ } from "./raiz-registrada";
import type { Carta } from "./sorteio";
import type { PassoDaLeitura } from "./estado-da-leitura";

function simbolosEm(carta: Carta): string {
  return carta.simbolos.join(", ");
}

function blocoDaCartaRevelada(indice: number, carta: Carta, total: number): string {
  return [
    "",
    "",
    `LEITURA — REVELE A CARTA ${indice} DE ${total} (código sorteou de verdade; use exatamente esta carta, nesta ordem)`,
    `Carta sorteada: "${carta.nome}". Símbolos: ${simbolosEm(carta)}.`,
    `Sentido geral: ${carta.sentido.geral}`,
    `Se a pergunta dela for de amor: ${carta.sentido.amor}`,
    `Se for de dinheiro: ${carta.sentido.dinheiro}`,
    `Se for de saúde: ${carta.sentido.saude}`,
    `Sua mensagem começa EXATAMENTE com "CARTA ${indice}: ${carta.nome}" (uma linha só, esse marcador). Depois, em 2–3 frases curtas: descreva 1–2 símbolos da carta, escolha o sentido (geral ou o ângulo que combina com o que ela contou) e ligue com a pergunta ou situação que ela trouxe — nunca leia o cartão inteiro solto. Feche perguntando o que ela sentiu ou achou daquilo, e espere ela responder antes de seguir. Não revele a próxima carta neste turno, mesmo que ela peça.`,
  ].join("\n");
}

function blocoDaCausaRaiz(cartas: readonly Carta[]): string {
  const nomes = cartas.map((c) => c.nome).join(", ");
  const n = cartas.length;
  return [
    "",
    "",
    `LEITURA — CAUSA RAIZ (as ${n} cartas já foram reveladas; código sorteou: ${nomes})`,
    `Agora una as ${n} cartas numa síntese só, em português simples e como POSSIBILIDADE (\"as cartas mostram\", \"pode ser que\"), nunca como causa comprovada. Use SÓ o que ela contou: a pergunta dela, o que ela já tentou e as áreas da vida que ela mesma citou. Sono, dinheiro, relacionamento ou qualquer outra área só entram se ela falou delas; nunca presuma dificuldade nem amplie o problema. Se ela contou o que tentou, não conclua que não resolve: no máximo reconheça \"pelo que você contou, isso ainda não trouxe o alívio que você buscava\". O jeito de dizer (quantos balões, a pergunta do fim) é o do seu roteiro; sem roteiro para isso, feche perguntando se faz sentido para ela.`,
    `Se ela respondeu à ${n}ª carta com uma dúvida ou outro assunto, responda só a isso, curto, SEM a marca: a síntese fica para a próxima resposta. A marca ${MARCA_DA_RAIZ}, no fim da mensagem, só vai na resposta que ENTREGA a síntese das ${n} cartas (ela não aparece para a pessoa e diz ao sistema que esta etapa terminou).`,
  ].join("\n");
}

function blocoDaLeituraEncerrada(cartas: readonly Carta[], semEvidencia = false, reparoEsgotado = false): string {
  const nomes = cartas.map((c) => c.nome).join(", ");
  const n = cartas.length;
  // SÍNTESE PENDENTE (releitura de 22/11/2026): o bloco antigo dizia "pode fazê-la quando couber" e, na mesma frase, mandava
  // seguir para o trabalho, o valor e o link — a leitura grátis terminava sem a síntese e a venda andava. Agora é UMA resposta
  // de reparo com a síntese primeiro; se ela também sair sem a marca, o bloco para de pedir (sem loop).
  if (semEvidencia && !reparoEsgotado) {
    return [
      "",
      "",
      `LEITURA — SÍNTESE PENDENTE (as ${n} cartas já saíram: ${nomes}; a síntese delas ainda não foi entregue)`,
      `Nesta resposta, ANTES de falar de trabalho, valor ou link: una as ${n} cartas numa síntese curta, como possibilidade ("as cartas mostram", "pode ser que"), usando só o que ela contou, e responda ao que ela acabou de dizer. Escreva no fim a marca ${MARCA_DA_RAIZ} (ela não aparece para a pessoa). A síntese faz parte da leitura grátis: nunca a cobre.`,
      "Se ela pediu o valor, o Pix ou disse que quer pagar, a síntese vem curta e o que ela pediu sai nesta mesma resposta, depois da síntese. Fora isso, o trabalho e o valor ficam para a próxima resposta.",
      `A leitura tem só ${n} cartas. NUNCA revele outra carta nem escreva "CARTA ${n + 1}".`,
    ].join("\n");
  }
  return [
    "",
    "",
    semEvidencia
      ? `LEITURA — AS ${n} CARTAS JÁ SAÍRAM (${nomes}). Se ainda não ligou as ${n} numa síntese, pode fazê-lo quando couber, curto, e só então escreva no fim a marca ${MARCA_DA_RAIZ}.`
      : `LEITURA — JÁ TERMINOU (foram ${n} cartas: ${nomes}; a causa raiz já foi dita)`,
    `A leitura tem só ${n} cartas. NUNCA revele outra carta, nunca escreva "CARTA ${n + 1}" nem ofereça "a próxima camada" ou "a próxima carta". Se ela pedir mais cartas, diga que a leitura dela foi dessas ${n} e retome o que elas mostraram. Siga o roteiro a partir daqui: o trabalho certo para a dor dela, o valor e o link, conforme estas instruções.`,
  ].join("\n");
}

/**
 * Como a resposta paga fala da OUTRA pessoa. Decisão do dono em 20/10/2026: quem paga a pergunta quer saber dela, e
 * quem fala é o tarô — a resposta pode dizer o que as cartas mostram sobre o outro, sempre como leitura das cartas,
 * nunca como certeza nem como promessa de volta, resultado ou data.
 */
const SOBRE_A_OUTRA_PESSOA =
  'Se a pergunta for sobre outra pessoa, diga o que as CARTAS mostram dela ("as cartas mostram que ele…", "aqui aparece nele…"): o momento dela, o que ela tende a sentir e a fazer. É a leitura das cartas, não uma certeza: não afirme como fato, não prometa volta, resultado nem data.';

/**
 * CLAREZA: 01/01/2027, a cliente pagou R$ 50 perguntando "se ele volta e em que tempo", recebeu cinco cartas de imagens
 * ("uma direção dividida que segura o movimento"), disse três vezes que não entendeu e a explicação repetiu as mesmas
 * frases e ofereceu outra compra. Quem paga precisa sair sabendo a resposta.
 */
const PALAVRAS_DO_DIA_A_DIA =
  'Fale como quem explica para uma amiga na cozinha: frases curtas e palavras do dia a dia. Imagem da carta ("caminho", "nó", "medida", "despertar", "direção") só com o que ela quer dizer na vida dela logo em seguida.';

const NAO_ENTENDEU =
  /n[ãa]o\s+(?:\S+\s+){0,2}(?:entend|compreend)|\b(?:me\s+)?(?:explica|explique|explicando|esp(?:l|r)ica|esp(?:l|r)icando)\b|confus[ao]\b|(?:dinheiro|valor)\s+de\s+volta|reembols|estorn|me\s+enganou|fui\s+enganad/i;

const AGORA_ENTENDEU = /\bentendi\b|\bcompreendi\b|\b(?:ficou|t[áa]|est[áa])\s+claro\b/i;

/** Numa das últimas falas ela disse que não entendeu ou que se sente enganada, e ainda não disse que entendeu. Pura. */
export function pediuExplicacao(mensagens: readonly { direction: string; body: string | null }[]): boolean {
  const dela = mensagens.filter((m) => m.direction === "inbound").slice(-6).reverse();
  for (const m of dela) {
    if (NAO_ENTENDEU.test(m.body ?? "")) return true;
    if (AGORA_ENTENDEU.test(m.body ?? "")) return false;
  }
  return false;
}

const EXPLICAR_DE_NOVO = [
  "",
  "ELA NÃO ENTENDEU A LEITURA QUE PAGOU: explicar é a única tarefa desta resposta, e faz parte do que ela já pagou (sem nova cobrança e sem limite de duas frases).",
  '1) Primeiro balão: a resposta direta à pergunta dela, com as palavras dela ("Você me perguntou se ele volta. As cartas mostram que…"). 2) Segundo balão: o porquê, em duas frases, sem nome de carta. 3) Terceiro balão: uma coisa só para ela fazer nesta semana. Feche com "Ficou claro, ou quer que eu explique de outro jeito?".',
  "Use palavras DIFERENTES das que você já usou: repetir o que ela não entendeu não explica. Se ela pediu áudio, explique em áudio.",
  "Não ofereça produto, não repita chave, valor nem cobrança que ficou de pé, e não pergunte se ela conseguiu pagar. Se ela pedir o dinheiro de volta ou disser que foi enganada, peça desculpas por não ter ficado claro e explique; não discuta, não diga que a culpa é dela e não prometa nem negue devolução.",
].join("\n");

/** A pergunta paga: o mesmo formato das cartas (com a foto), e no fim a resposta à pergunta, não o trabalho. */
function blocoDaPerguntaPaga(passo: PassoDaLeitura, nome: string, quantidade = 1, explicar = false): string {
  const nomes = passo.cartas.map((c) => c.nome).join(", ");
  if (passo.passo === "revelar_carta") {
    return (
      blocoDaCartaRevelada(passo.indice, passo.carta, passo.cartas.length).replace(
        "LEITURA — REVELE A CARTA",
        `PERGUNTA PAGA (*${nome}*) — REVELE A CARTA`,
      ) +
      `\nEsta leitura é a pergunta que ela PAGOU: use este formato "CARTA ${passo.indice}:" (o sistema manda a foto da carta), mesmo que o roteiro diga que esse formato é só da leitura gratuita. Ligue a carta à pergunta paga: a primeira frase depois do marcador já diz o que esta carta responde à pergunta dela. ${PALAVRAS_DO_DIA_A_DIA}`
    );
  }
  if (passo.passo === "causa_raiz") {
    return [
      "",
      "",
      `PERGUNTA PAGA (*${nome}*${quantidade > 1 ? `, ${quantidade} perguntas` : ""}) — A RESPOSTA (as ${passo.cartas.length} cartas já foram reveladas: ${nomes})`,
      quantidade > 1
        ? `Ela pagou ${quantidade} perguntas, e as ${passo.cartas.length} cartas são a mesa de todas elas. Responda AS ${quantidade}, uma por uma, na ordem em que ela listou, cada uma em 1 ou 2 balões curtos começando pela pergunta ("Sobre [a pergunta]: …"): o que as cartas mostram para ela e uma orientação prática. Fale em português simples e em tendência.`
        : `Agora una as ${passo.cartas.length} cartas e RESPONDA a pergunta que ela pagou, em 2 a 4 balões curtos, em português simples: o que as cartas mostram para essa pergunta e uma orientação prática para os próximos dias. O primeiro balão é a resposta direta, começando pela pergunta com as palavras dela ("Você me perguntou se ele volta e quando: as cartas mostram que…"), incluindo o que elas mostram do tempo se ela perguntou de tempo. Não passe carta por carta. Fale em tendência.`,
      PALAVRAS_DO_DIA_A_DIA,
      SOBRE_A_OUTRA_PESSOA,
      `Na resposta em que você responder a pergunta paga, escreva no fim a marca ${MARCA_DA_RAIZ} (ela não aparece para a pessoa). Se ela trouxe uma dúvida antes, responda a dúvida sem a marca.`,
      explicar
        ? EXPLICAR_DE_NOVO
        : "Depois da resposta, num balão final, SUGIRA UMA pergunta nova que nasce do que as cartas mostraram e que ela vai querer saber (curiosidade, nunca medo), e pergunte se ela quer que você abra a mesa pra ela. Não mande cobrança neste turno: só se ela disser que quer.",
    ].join("\n");
  }
  return [
    "",
    "",
    `PERGUNTA PAGA (*${nome}*) — JÁ RESPONDIDA (cartas: ${nomes})`,
    `A pergunta que ela pagou já foi respondida com estas ${passo.cartas.length} cartas. NÃO revele outra carta. Se ela quiser perguntar outra coisa às cartas, é uma pergunta NOVA: cobre de novo, como está em COBRANÇAS À PARTE. Dúvida sobre o que estas cartas disseram NÃO é pergunta nova: explique sem cobrar.`,
    ...(explicar ? [EXPLICAR_DE_NOVO] : []),
  ].join("\n");
}

/**
 * O bloco pra ESTE turno. `""` quando não há leitura na conversa. `pergunta`: esta é a rodada de uma pergunta
 * PAGA (`perguntaPagaRecente`), com o nome da cobrança.
 */
export function blocoDaLeitura(
  passo: PassoDaLeitura | null,
  pergunta?: { nome: string; quantidade?: number } | null,
  /** O turno é uma retomada de silêncio: ela não respondeu à última fala. */
  toqueDeSilencio = false,
  /** `pediuExplicacao`: na leitura paga, explicar vem antes de qualquer oferta. */
  explicar = false,
): string {
  if (passo === null) return "";
  if (toqueDeSilencio && aguardaRespostaDela(passo)) return blocoDaLeituraEmEspera(passo.cartas);
  if (pergunta) return blocoDaPerguntaPaga(passo, pergunta.nome, pergunta.quantidade ?? 1, explicar);
  if (passo.passo === "revelar_carta") return blocoDaCartaRevelada(passo.indice, passo.carta, passo.cartas.length);
  if (passo.passo === "encerrada") return blocoDaLeituraEncerrada(passo.cartas, passo.semEvidencia === true, passo.reparoEsgotado === true);
  return blocoDaCausaRaiz(passo.cartas);
}

/**
 * A carta já revelada espera a resposta dela. Medido em 22/11/2026: a retomada de 3 minutos acordava a agente, o bloco do
 * turno dizia "revele a carta 2" (ou "faça a síntese"), e a leitura andava sozinha: carta 2 e carta 3 viradas sem uma
 * palavra dela, síntese repetida em dois toques. Na retomada, a leitura NÃO anda: só retoma a pergunta da última carta.
 * A carta 1 com os números já escolhidos é a resposta que ela espera, e sai normalmente.
 */
function aguardaRespostaDela(passo: PassoDaLeitura): boolean {
  if (passo.passo === "revelar_carta") return passo.indice > 1;
  if (passo.passo === "causa_raiz") return true;
  return passo.semEvidencia === true && passo.reparoEsgotado !== true;
}

function blocoDaLeituraEmEspera(cartas: readonly Carta[]): string {
  return [
    "",
    "",
    `LEITURA — ESPERANDO A RESPOSTA DELA (retomada de silêncio; cartas da mesa: ${cartas.map((c) => c.nome).join(", ")})`,
    "Ela ainda não respondeu à sua última pergunta. NÃO revele a próxima carta, NÃO faça a síntese e NÃO fale de trabalho nem de valor. Em UM balão curto, pelo nome, retome com outras palavras a pergunta da última carta, fácil de responder.",
  ].join("\n");
}
