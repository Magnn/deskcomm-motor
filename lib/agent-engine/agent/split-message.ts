/**
 * A QUEBRA DE LINHA ESCRITA POR EXTENSO — o modelo manda os dois caracteres `\` e `n` no lugar da
 * quebra, e a pessoa lê "\n\nVocê não precisa segurar isso sozinha" no aparelho.
 *
 * ⚠️ Medido em produção de 07 a 11/10/2026: cerca de 100 mensagens por dia saíram assim. Acontece
 * quando o roteiro do agente descreve os balões como "separados por \n\n" — o modelo copia a
 * notação. Além de aparecer na tela, o divisor de bolhas não reconhece a notação como parágrafo,
 * e o corte cai no meio da frase.
 *
 * Uma sequência de duas ou mais vira quebra sempre. Uma sozinha só vira quando não está colada numa
 * letra minúscula ou dígito: `C:\novo` e `\nome` são texto de quem fala de arquivo, não quebra. Pura.
 */
export function quebrasDeVerdade(texto: string): string {
  return texto.replace(/(?:\\r)?\\n(?:[ \t]*(?:\\r)?\\n)*/g, (trecho, posicao: number, inteiro: string) => {
    const quantas = trecho.split('\\n').length - 1;
    const depois = inteiro[posicao + trecho.length] ?? '';
    if (quantas === 1 && /[a-z0-9_]/.test(depois)) return trecho;
    return '\n'.repeat(quantas);
  });
}

/**
 * Quebra o texto da resposta em "bolhas" curtas (Onda 4) — parágrafo → sentença
 * → palavra, juntando pedaços adjacentes que caibam em maxChars. Puro. Usado no
 * send do agente quando split_messages está on; o pacing anti-ban espaça cada
 * bolha. Nunca devolve bolha vazia nem (salvo palavra atômica gigante) > maxChars.
 */
/** Um parágrafo que é um código Pix "copia e cola" (EMV): começa por 000201 e não tem quebra de linha. */
export function ehCodigoDoPix(paragrafo: string): boolean {
  return /^000201[0-9A-Za-z]/.test(paragrafo) && paragrafo.length >= 60 && !paragrafo.includes("\n");
}

/**
 * Um parágrafo que é só uma chave Pix (telefone, CPF, CNPJ, e-mail ou aleatória). Ela vai para o balão sozinha: colada
 * na frase vizinha, quem toca em Copiar leva a frase junto e o banco não acha a chave.
 */
export function ehChavePixSozinha(paragrafo: string): boolean {
  return (
    /^\+?\d{11,14}$/.test(paragrafo) ||
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(paragrafo) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paragrafo)
  );
}

const vaiSozinhoNoBalao = (paragrafo: string): boolean => ehCodigoDoPix(paragrafo) || ehChavePixSozinha(paragrafo);

export function splitIntoBubbles(text: string, maxChars: number): string[] {
  const trimmed = (text ?? "").trim();
  if (trimmed === "") return [];
  // O CÓDIGO DO PIX É UM BALÃO SÓ, SEMPRE. Ele passa do limite e tem espaço no meio (o nome de quem
  // recebe): partido em dois, ou colado na frase vizinha, deixa de ser pagável. Cada parágrafo que é um
  // código vai inteiro e sozinho; o que vem antes e depois é cortado como sempre.
  const paragrafos = trimmed.split(/\n{2,}/).map((p) => p.trim()).filter((p) => p !== "");
  if (paragrafos.some(vaiSozinhoNoBalao)) {
    const saida: string[] = [];
    let pendente: string[] = [];
    const despejar = () => {
      if (pendente.length > 0) saida.push(...splitIntoBubbles(pendente.join("\n\n"), maxChars));
      pendente = [];
    };
    for (const p of paragrafos) {
      if (vaiSozinhoNoBalao(p)) {
        despejar();
        saida.push(p);
      } else pendente.push(p);
    }
    despejar();
    return saida;
  }
  if (trimmed.length <= maxChars) return [trimmed];

  // Unidades atômicas: parágrafos → sentenças. Cada unidade que ainda estoura é
  // quebrada por palavra.
  const units: string[] = [];
  for (const para of trimmed.split(/\n{2,}/)) {
    const p = para.trim();
    if (p === "") continue;
    if (p.length <= maxChars) {
      units.push(p);
      continue;
    }
    for (const sentence of splitSentences(p)) {
      if (sentence.length <= maxChars) units.push(sentence);
      else units.push(...splitWords(sentence, maxChars));
    }
  }

  // Junta unidades adjacentes enquanto couberem (com espaço).
  const bubbles: string[] = [];
  let cur = "";
  for (const u of units) {
    const joined = cur === "" ? u : `${cur} ${u}`;
    if (joined.length <= maxChars) {
      cur = joined;
    } else {
      if (cur !== "") bubbles.push(cur);
      cur = u;
    }
  }
  if (cur !== "") bubbles.push(cur);
  return bubbles;
}

/**
 * Divide em sentenças mantendo a pontuação final (. ! ?).
 *
 * O "." NÃO conta como fim de frase quando está entre dois dígitos — separador
 * de milhar/decimal brasileiro ("R$ 10.990,00", "12.990"). Sem esta guarda,
 * TODO preço em reais virava duas "sentenças" ("R$ 10." e "990 no cartão…"),
 * que a bolha seguinte às vezes junta com espaço espúrio ("R$ 7. 990") e às
 * vezes manda em bolhas do WhatsApp SEPARADAS — e um cliente que só via a
 * primeira lia "R$ 10" como preço fechado de um produto de R$ 10.990.
 * Medido em produção (2026-09-04): a moto DT3 (R$ 10.990) anunciada
 * como "R$ 10" reais.
 */
function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const end = m.index + m[0].length;
    const nextChar = text[end];
    // Fim de frase só com espaço (ou o fim) depois do ponto. Medido em 14/12/2026: o link do app saiu como
    // "https://acassia. tech/…" — o ponto do domínio virou fim de frase e a junta das frases pôs um espaço. O mesmo
    // vale para número ("1.234"), e-mail e qualquer endereço.
    if (nextChar !== undefined && !/\s/.test(nextChar)) continue;
    out.push(text.slice(start, end).trim());
    start = end;
  }
  const resto = text.slice(start).trim();
  if (resto !== "") out.push(resto);
  return out.length > 0 ? out.filter((s) => s !== "") : [text];
}

/** Última linha de defesa: agrupa palavras até maxChars; palavra atômica > max vai sozinha. */
function splitWords(text: string, maxChars: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if (w === "") continue;
    const joined = cur === "" ? w : `${cur} ${w}`;
    if (joined.length <= maxChars) cur = joined;
    else {
      if (cur !== "") out.push(cur);
      cur = w;
    }
  }
  if (cur !== "") out.push(cur);
  return out;
}

/**
 * Outcome mínimo que o send do canal devolve (subconjunto usado aqui).
 * messageId casa com o shape real de ChannelSendResult (string | null | undefined
 * conforme o kind) — não apenas string opcional.
 */
export interface BubbleOutcome {
  kind: string;
  messageId?: string | null;
}

export interface SendInBubblesOpts<T extends BubbleOutcome = BubbleOutcome> {
  enabled: boolean;
  maxChars: number;
  send: (body: string, ultima?: boolean) => Promise<T>;
  sleep: (ms: number) => Promise<void>;
  /**
   * ms de pausa entre bolhas (só entre, não antes da 1ª). Recebe a bolha que VAI sair: com um
   * ritmo escolhido (`lib/ritmo/tipos.ts`) a pausa é o tempo de digitá-la.
   */
  jitter: (proximaBolha: string) => number;
  /** Chamado antes de cada pausa entre bolhas — o gancho do "digitando…". Não é aguardado. */
  aoEsperarEntre?: () => void;
  /**
   * Roda UMA vez, antes do 1º envio, recebendo a 1ª bolha — é o gancho do
   * atraso humano do turno ("digitando…" + espera proporcional; ver
   * `atraso-humano.ts`).
   *
   * Recebe a 1ª BOLHA, não o corpo inteiro, e a diferença é a que se vê no
   * aparelho: quem escreve em bolhas manda a primeira assim que ela fica
   * pronta, não depois de digitar as cinco. Dimensionar a espera pelo corpo
   * todo faria uma resposta longa e picotada ficar parada no teto antes da
   * primeira palavra aparecer.
   *
   * UMA vez, e não por bolha, porque entre bolhas já existe o jitter anti-ban:
   * chamá-lo a cada uma somaria duas esperas na mesma pausa.
   *
   * OPCIONAL — sem ele o comportamento é exatamente o de antes, que é o que
   * mantém os testes existentes intactos. Chamador de produção há UM só
   * (`inbound-turn.ts`); o turno de follow-up NÃO passa por aqui — ele fala com
   * `channel.send` direto (`followup-turn.ts:604`), então a mensagem proativa
   * segue saindo sem pausa humana. É escopo deliberado: o "rápido demais" que
   * este gancho conserta é o da RESPOSTA que chega junto com o "✓✓" do cliente,
   * e um follow-up não responde a nada que ele acabou de mandar.
   */
  antesDaPrimeira?: (primeiraBolha: string) => Promise<void>;
}

/**
 * Envia o corpo em bolhas quando `enabled`; senão um envio só. Cada bolha passa
 * pelo mesmo `send` (que no runtime é o channel.send pós-guardrails, com seq++).
 * Para no 1º outcome que não seja de sucesso ('sent'/'already_sent'/'queued')
 * e o devolve — não segue mandando bolha após veto/bloqueio/falha.
 *
 * LIMITAÇÃO CONHECIDA: o contador de cap diário do pacing anti-ban (recordSend)
 * conta o send lógico UMA vez por turno, então um turno de N bolhas avança o cap
 * em 1, não N — aceitável por ora (doutrina: "anti-ban gateia uma vez"); revisitar
 * se o warm-up precisar de precisão por mensagem física.
 */
export const OK_KINDS = new Set(["sent", "already_sent", "queued"]);

/**
 * A decisão de fatiamento do `sendInBubbles`, exposta separadamente (issue #654).
 *
 * O turno precisa saber QUAL é a primeira bolha ANTES de o guardrail tomar o
 * lock do número: desde o conserto da #654 a pausa humana é paga fora da
 * transação (no `esperaForaDoLock` do turno; o dimensionamento é o de
 * `atraso-humano.ts`), e ela é medida pela primeira bolha — não pelo corpo todo.
 * Duas cópias desta lógica fariam a
 * pausa medir um texto e o canal mandar outro.
 *
 * Pura: sem I/O, sem relógio, sem canal. Devolve `[]` para corpo vazio (quem
 * chama decide — o `sendInBubbles` passa o corpo original ao `send`).
 */
export function splitForSend(body: string, enabled: boolean, maxChars: number): string[] {
  if (enabled) return limitarBolhas(body, maxChars);
  // MENSAGEM ÚNICA (economia de mensagem cobrada) COM CÓDIGO OU CHAVE DO PIX: ele vai sozinho mesmo assim.
  // Medido em produção em 11/10/2026: o primeiro Pix real saiu no meio de um texto de 843 caracteres, e
  // código no meio do texto não se copia com um toque — é preciso selecionar à mão, e a pessoa desiste.
  // São no máximo três mensagens: o que vem antes, o código, o que vem depois.
  const paragrafos = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  const i = paragrafos.findIndex(vaiSozinhoNoBalao);
  if (i < 0) return [body];
  const antes = paragrafos.slice(0, i).join("\n\n");
  const depois = paragrafos.slice(i + 1).join("\n\n");
  return [antes, paragrafos[i]!, depois].filter((p) => p !== "");
}

/**
 * Quantas bolhas uma resposta pode virar. Cada bolha é uma notificação no aparelho de quem recebe: uma
 * resposta longa picotada em cinco ou seis chega como rajada, e rajada é o que faz a pessoa bloquear o
 * número — bloqueio e denúncia são o que restringe a conta no canal (medido em produção em 07/10/2026:
 * conta oficial restrita por 30 dias por "spam").
 */
export const MAXIMO_DE_BOLHAS = 3;

/** O maior corpo que o canal aceita numa mensagem de texto. */
const TETO_DA_BOLHA = 4000;

/**
 * As bolhas da resposta, no máximo `MAXIMO_DE_BOLHAS`. Quando o corte por `maxChars` passa do teto, o
 * tamanho da bolha cresce até caber — os cortes continuam em parágrafo e frase, e nenhum texto se perde.
 * Só um corpo maior que `MAXIMO_DE_BOLHAS × TETO_DA_BOLHA` ainda passa do teto. Pura.
 */
function limitarBolhas(body: string, maxChars: number): string[] {
  // OS BALÕES QUE A AGENTE ESCREVEU: de 2 a `MAXIMO_DE_BOLHAS` parágrafos viram um balão cada, mesmo curtos. Desde
  // 02/12/2026 ela escreve a resposta inteira numa chamada (`dieta-de-contexto.ts`); antes, cada balão era uma
  // chamada da ferramenta, e juntar parágrafos curtos aqui mudaria o ritmo da conversa.
  const paragrafos = body.split(/\n{2,}/).map((p) => p.trim()).filter((p) => p !== "");
  if (paragrafos.length >= 2 && paragrafos.length <= MAXIMO_DE_BOLHAS && paragrafos.every((p) => p.length <= maxChars))
    return paragrafos;
  let tamanho = maxChars;
  let bolhas = splitIntoBubbles(body, tamanho);
  while (bolhas.length > MAXIMO_DE_BOLHAS && tamanho < TETO_DA_BOLHA) {
    tamanho = Math.min(TETO_DA_BOLHA, Math.ceil(tamanho * 1.25));
    bolhas = splitIntoBubbles(body, tamanho);
  }
  return bolhas;
}

export async function sendInBubbles<T extends BubbleOutcome>(
  body: string,
  opts: SendInBubblesOpts<T>,
): Promise<T> {
  const bubbles = splitForSend(body, opts.enabled, opts.maxChars);
  if (bubbles.length === 0) return opts.send(body); // corpo vazio: deixa o canal decidir
  let last: T | undefined;
  for (let i = 0; i < bubbles.length; i++) {
    // Antes da 1ª: o atraso humano do turno. Entre as demais: o jitter anti-ban
    // que já existia. Nunca os dois na mesma pausa.
    if (i === 0) await opts.antesDaPrimeira?.(bubbles[0]!);
    else {
      opts.aoEsperarEntre?.();
      await opts.sleep(opts.jitter(bubbles[i]!));
    }
    last = await opts.send(bubbles[i]!, i === bubbles.length - 1);
    if (!OK_KINDS.has(last.kind)) return last; // veto/bloqueio/falha: para aqui
  }
  return last!;
}
