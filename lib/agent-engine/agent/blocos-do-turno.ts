/**
 * A FILA DE BLOCOS que o turno anexa ao FIM do system prompt.
 *
 * O modelo pequeno só obedece a molde literal — regra em prosa é ignorada perto de
 * um terço das vezes —, então o que depende de ONDE a conversa está (o preço já
 * dito, a carta sorteada, o trabalho pago, o anúncio de origem) é contado pelo
 * código e entra no prompt como um bloco pronto. Cada bloco nasce no seu módulo
 * (`lib/anuncio`, `lib/leitura`, `lib/preco`, `lib/entrega`); este arquivo é a
 * única autoridade sobre EM QUE ORDEM eles entram.
 *
 * ── Por que a ordem tem dono ───────────────────────────────────────────────
 *
 * Ela era uma linha de `inbound-turn.ts` (`${system}${a}${b}${c}${d}`), e dois
 * testes fixavam essa linha inteira como texto: cada bloco novo quebrava os dois
 * sem que nenhuma regra tivesse mudado, e um deles ficou vermelho na `main`
 * quando o bloco do anúncio entrou. Aqui a ordem é DADO (`BLOCOS_DO_TURNO`) e o
 * teste a afirma sobre a função, não sobre o texto do arquivo.
 *
 * ── A ordem, e por quê ─────────────────────────────────────────────────────
 *
 *   1. `identidade` — BASE: quem o agente é e como fala (aba Identidade, definida
 *                     pelo dono do negócio). Abre a fila: é o contexto-base.
 *   2. `oferta`   — BASE: o que a empresa vende, em fatos (aba Oferta, definida pelo
 *                   dono do negócio). Sem preço: o valor mora no bloco de preço.
 *   3. `consciencia` — BASE: quem é esta pessoa e o quanto já entende do próprio problema (aba
 *                   Consciência, definida pelo dono do negócio). Calibra COMO conduzir até a oferta;
 *                   vem depois dela, de que depende, e ANTES de objeções, que a decisão já considera.
 *   4. `objecoes` — BASE: como responder ao que a pessoa levanta para não fechar (aba
 *                   Objeções, definida pelo dono do negócio). Vem depois da oferta, de que
 *                   depende, e ANTES do preço: valor e desconto são do bloco de preço, que vence.
 *   4b. `catalogo` — BASE: o catálogo das cobranças à parte e a parte fixa da chave Pix. Mesmo texto para
 *                   toda pessoa (o que é DESTA pessoa — o que ela pagou, os valores liberados — fica no
 *                   `preco`). Vem ANTES de tudo que muda a cada turno por causa do CACHE do provedor: o
 *                   prefixo só é lido do cache até o primeiro caractere diferente, e estes ~17 mil
 *                   caracteres por turno iam a preço cheio quando ficavam depois da leitura e do estilo
 *                   (medido em 21/12/2026: 72% do gasto com o modelo era entrada fora do cache).
 *   5. `anuncio`  — INFORMATIVO: de que anúncio a pessoa veio.
 *   6. `estilo`   — ESTILO UNIVERSAL: o que a agente já repetiu (abertura, fecho,
 *                   frase feita, emoji). Regra de forma, a mais fraca do prompt.
 *   7. `fluxo`    — DIRETIVO: o objetivo da etapa de um fluxo que pôs este agente no comando (nó
 *                   "Agente de IA") e quantas respostas restam. Geral: vem ANTES dos diretivos
 *                   específicos do funil, que vencem se houver conflito.
 *   8. `leitura`  — DIRETIVO: qual carta revelar agora (ou a causa raiz).
 *   9. `preco`    — DIRETIVO: o degrau de preço e o que dizer.
 *  10. `combinado` — DIRETIVO: o retorno que a pessoa já tem marcado (quem só paga no dia tal) e como
 *                   se comportar até lá. Depois do preço de propósito: enquanto a data não chega, "não
 *                   refaça a oferta" tem de vencer o molde de negociação.
 *  11. `entrega`  — DIRETIVO: o guia do trabalho que a pessoa já pagou.
 *  12. `atropelo` — DIRETIVO: a pessoa escreveu de novo sem ter lido a resposta anterior; este turno não
 *                   repete o que já saiu (`resposta-atropelada.ts`). Depois dos diretivos do funil porque
 *                   "não repita" tem de vencer o molde que mandaria dizer tudo outra vez.
 *  13. `limites`  — PROIBIÇÃO DO DONO: o que o agente nunca diz nem promete e os assuntos que não
 *                   discute (aba Limites). ÚLTIMO de propósito: o que o dono PROÍBE tem de vencer o que
 *                   o funil manda — se um limite conflita com leitura, preço ou entrega, o limite ganha.
 *
 * A base, o informativo e o estilo vão ANTES dos diretivos para que, num
 * conflito, leitura, preço e entrega vençam: o modelo dá mais peso ao que vem por
 * último. (O estilo ainda diz, no próprio texto, que molde literal manda; e a
 * identidade também.) A identidade vem ANTES do estilo de propósito: o estilo
 * universal é a regra mais fraca e não desfaz uma escolha explícita do cliente.
 * Entre os diretivos a ordem é a do funil (revelar → cobrar → entregar). Os limites do
 * dono fecham a fila: a proibição vence o funil, e não o contrário.
 *
 * ── Bloco novo ─────────────────────────────────────────────────────────────
 *
 * Um nome em `BLOCOS_DO_TURNO`, na posição certa, e a chave no objeto que
 * `inbound-turn.ts` passa. `BlocosDoTurno` exige TODAS as chaves e o objeto
 * literal recusa chave que não esteja na fila: esquecer um dos dois lados é erro
 * de `pnpm typecheck`, não um bloco que some em silêncio.
 *
 * Sem nenhum bloco (todos ''), o system sai idêntico ao de entrada — o prefixo
 * estável e cacheável não muda.
 */
export const BLOCOS_DO_TURNO = ['identidade', 'oferta', 'consciencia', 'objecoes', 'catalogo', 'anuncio', 'estilo', 'fluxo', 'leitura', 'preco', 'combinado', 'entrega', 'atropelo', 'limites'] as const;

export type NomeDoBlocoDoTurno = (typeof BLOCOS_DO_TURNO)[number];

/** Um texto por bloco; '' quando o bloco não se aplica a este turno. */
export type BlocosDoTurno = Record<NomeDoBlocoDoTurno, string>;

/**
 * Os blocos que vão no SYSTEM: os de base, iguais para toda pessoa (o mesmo texto turno após turno). O resto
 * da fila vai na mensagem do turno, DEPOIS da conversa (`instrucoesDoTurno`).
 *
 * Por quê (21/12/2026): o provedor só lê do cache até o primeiro caractere diferente. Com a fila inteira no
 * system, o primeiro bloco que muda (leitura, estilo, atropelo) vinha ANTES da conversa, e a conversa — que
 * só cresce no fim, turno após turno — era paga a preço cheio em todo turno. Com os blocos que mudam depois
 * dela, a conversa de um turno é lida do cache no turno seguinte. A ORDEM entre os blocos não muda: os de
 * base continuam antes dos diretivos, e os limites continuam por último.
 */
export const BLOCOS_DO_SYSTEM = ['identidade', 'oferta', 'consciencia', 'objecoes', 'catalogo'] as const satisfies readonly NomeDoBlocoDoTurno[];

const noSystem = (nome: NomeDoBlocoDoTurno): boolean => (BLOCOS_DO_SYSTEM as readonly string[]).includes(nome);

/** O system do turno: a base + os blocos de base que se aplicam, na ordem de `BLOCOS_DO_TURNO`. */
export function comporSystemDoTurno(system: string, blocos: BlocosDoTurno): string {
  return BLOCOS_DO_TURNO.filter(noSystem).reduce((texto, nome) => texto + blocos[nome], system);
}

/** Os blocos que mudam a cada turno, na ordem da fila. Vão na mensagem do turno, depois da conversa. '' sem nenhum. */
export function instrucoesDoTurno(blocos: BlocosDoTurno): string {
  return BLOCOS_DO_TURNO.filter((nome) => !noSystem(nome)).reduce((texto, nome) => texto + blocos[nome], '');
}
