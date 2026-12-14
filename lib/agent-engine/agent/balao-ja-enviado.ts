/**
 * O AGENTE NÃO REENVIA O MESMO BALÃO.
 *
 * ─── O caso ───────────────────────────────────────────────────────────────────────────
 * Medido em produção em 11/10/2026: três vezes em seis horas a pessoa recebeu de novo, palavra
 * por palavra, balões que tinha acabado de receber. Em duas, a retomada de silêncio (três minutos
 * sem resposta) refez a etapa inteira que o turno anterior já tinha enviado; na terceira, o mesmo
 * balão saiu duas vezes dentro da mesma resposta. Texto idêntico repetido é o sinal mais claro de
 * automação que uma conversa pode dar.
 *
 * ─── A regra ──────────────────────────────────────────────────────────────────────────
 * Antes de enviar, os balões do corpo são comparados com o que a conversa já recebeu de nós na
 * última hora. Balão igual sai do envio; os outros seguem. Se não sobrar nada, a ferramenta devolve
 * um erro de ensino, e o modelo escreve algo novo.
 *
 * Balão curto ("Sim, meu bem.", um link, uma saudação) NÃO entra na comparação: repetir uma frase
 * curta é conversa normal, e link de pagamento reenviado a pedido é função do produto.
 *
 * ─── A frase quase igual (14/12/2026) ───────────────────────────────────────────────
 * Texto idêntico era a minoria. Medido entre 06 e 13/12: 106 de 748 conversas novas receberam de novo, em
 * menos de 10 minutos, uma frase que já tinham lido — com uma palavra trocada. "Na quarta de manhã eu te
 * procuro, como combinamos." saiu 20 vezes numa noite para a mesma pessoa, ora sozinha, ora no começo de um
 * balão maior ("…, como a gente combinou. Até lá, se cuida"); "Na sexta eu te chamo pra acertar a Oração dos
 * Sonhos" saiu 11 vezes. A cliente escreveu "acho que estou falando com uma máquina".
 *
 * Por isso, além do balão inteiro, cada FRASE com pelo menos `PALAVRAS_MINIMAS_DA_FRASE` palavras é
 * comparada com as frases já enviadas: igual, ou com quase todas as palavras da menor contidas na maior
 * (`SOBREPOSICAO_DE_FRASE_REPETIDA`), sai do balão. O resto do balão segue; balão que esvazia sai inteiro.
 * Frase curta ("Tô aqui com você.", "Prefere no Pix ou no cartão?") segue livre, como o balão curto.
 *
 * Puro. Quem lê o histórico é o turno.
 */

/** Abaixo disto o balão não é comparado. */
export const TAMANHO_MINIMO_DO_BALAO_COMPARADO = 60;

/** Minúsculas, sem acento, sem pontuação e com espaços colapsados: "igual" para quem lê. */
export function chaveDoBalao(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function comparavel(balao: string): boolean {
  const t = balao.trim();
  return t.length >= TAMANHO_MINIMO_DO_BALAO_COMPARADO && !/https?:\/\//i.test(t);
}

/** Frase com menos palavras que isto não é comparada. */
export const PALAVRAS_MINIMAS_DA_FRASE = 6;
/** Parte das palavras da frase menor que precisa estar na maior para as duas contarem como a mesma. */
export const SOBREPOSICAO_DE_FRASE_REPETIDA = 0.85;

/** As frases de um balão: corta depois de . ! ? ou … seguidos de espaço. Link não é cortado. */
export function frasesDoBalao(balao: string): string[] {
  return balao
    .split(/(?<=[.!?…])\s+/u)
    .map((f) => f.trim())
    .filter((f) => f !== '');
}

function palavrasDaFrase(frase: string): Set<string> {
  return new Set(chaveDoBalao(frase).split(' ').filter(Boolean));
}

function comparavelComoFrase(frase: string): boolean {
  return !/https?:\/\//i.test(frase) && palavrasDaFrase(frase).size >= PALAVRAS_MINIMAS_DA_FRASE;
}

/** Duas frases são a mesma para quem lê: a mesma chave, ou quase todas as palavras da menor na maior. */
export function mesmaFrase(a: Set<string>, b: Set<string>): boolean {
  const [menor, maior] = a.size <= b.size ? [a, b] : [b, a];
  if (menor.size < PALAVRAS_MINIMAS_DA_FRASE) return false;
  let comuns = 0;
  for (const p of menor) if (maior.has(p)) comuns += 1;
  return comuns / menor.size >= SOBREPOSICAO_DE_FRASE_REPETIDA;
}

export interface CorpoSemRepeticao {
  /** O corpo que segue para o envio (pode ser vazio). */
  corpo: string;
  /** Quantos balões e frases saíram por já terem sido enviados. */
  retirados: number;
}

/**
 * Tira do corpo os balões que a conversa já recebeu — e os que se repetem dentro do próprio corpo.
 * `jaEnviados` são os textos das mensagens que já saíram para esta conversa (cada mensagem é um balão).
 */
export function semBaloesJaEnviados(corpo: string, jaEnviados: readonly string[]): CorpoSemRepeticao {
  const vistos = new Set<string>();
  const frasesVistas: Set<string>[] = [];
  const guardarFrases = (balao: string) => {
    if (/https?:\/\//i.test(balao)) return;
    for (const f of frasesDoBalao(balao)) if (comparavelComoFrase(f)) frasesVistas.push(palavrasDaFrase(f));
  };
  for (const anterior of jaEnviados) {
    for (const b of anterior.split(/\n{2,}/)) {
      if (comparavel(b)) vistos.add(chaveDoBalao(b));
      guardarFrases(b);
    }
  }
  const ficam: string[] = [];
  let retirados = 0;
  for (const balao of corpo.split(/\n{2,}/)) {
    if (balao.trim() === '') continue;
    if (comparavel(balao)) {
      const chave = chaveDoBalao(balao);
      if (vistos.has(chave)) {
        retirados += 1;
        continue;
      }
      vistos.add(chave);
    }
    // Balão com link (cobrança, chave) segue inteiro: reenviar a pedido é função do produto.
    if (/https?:\/\//i.test(balao)) {
      ficam.push(balao);
      continue;
    }
    const frases = frasesDoBalao(balao);
    const novas = frases.filter((f) => {
      if (!comparavelComoFrase(f)) return true;
      const palavras = palavrasDaFrase(f);
      if (frasesVistas.some((v) => mesmaFrase(v, palavras))) {
        retirados += 1;
        return false;
      }
      frasesVistas.push(palavras);
      return true;
    });
    if (novas.length === frases.length) ficam.push(balao);
    else if (novas.some((f) => /\p{L}/u.test(f))) ficam.push(novas.join(' '));
  }
  return { corpo: ficam.join('\n\n'), retirados };
}

export const ERRO_DE_TEXTO_JA_ENVIADO = {
  ok: false as const,
  error: {
    code: 'texto_ja_enviado',
    message:
      'Você já enviou exatamente este texto nesta conversa há pouco. NÃO repita. Se a pessoa não respondeu, ' +
      'escreva UMA mensagem curta e nova (uma pergunta simples sobre o que ela achou); se respondeu, responda ao que ela disse.',
  },
};
