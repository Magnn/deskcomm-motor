/**
 * O GUIA DA ENTREGA — o material certo na mão da agente, sem depender de ela lembrar de procurá-lo.
 *
 * Pagou o "Abertura do Coração"? Então, neste turno, o guia de "Abertura do Coração" e as regras
 * gerais de entrega já estão no prompt. Antes isto era pedido à agente ("consulte no conhecimento"),
 * e no painel de Teste o modelo pequeno simplesmente NÃO chamava a busca: entregava de cabeça,
 * misturava o trabalho pago com outro e não perguntava as restrições (criança, pet, asma). A
 * busca, feita pelo código, tira essa decisão do modelo.
 *
 * Quando dispara: o contato tem a tag `pago` E `produto:<trabalho>` (as duas são postas pela compra
 * aprovada — `lib/pagamentos/compra-cakto.ts`). Sem as duas, nada é injetado e o turno segue como
 * sempre: quem só DISSE que pagou não recebe o entregável.
 *
 * Só entram trechos de materiais cujo nome começa por "Entregável" (as fichas de oferta e os outros
 * materiais do agente ficam de fora), e o bloco tem teto de tamanho: é custo de token por turno.
 */

import { slugDoProduto } from "@/lib/preco/pos-venda";
import { reais } from "@/lib/preco/tipos";

export const TRABALHOS_DA_ENTREGA: Readonly<Record<string, string>> = {
  "abertura-do-coracao": "Abertura do Coração",
  "abertura-da-prosperidade": "Abertura da Prosperidade",
  "limpeza-e-protecao": "Limpeza e Proteção",
  "desbloqueio-dos-caminhos": "Desbloqueio dos Caminhos",
  // Para quem perdeu alguém (03/12/2026): a ficha da cliente lê o luto, e nenhum dos quatro servia.
  "travessia-do-luto": "Travessia do Luto",
};

export interface TrabalhoPago {
  slug: string;
  nome: string;
}

/** Todos os trabalhos pagos, lidos das tags, na ordem das tags. Vazio se não pagou. */
export function trabalhosPagosDasTags(tags: readonly string[] | null | undefined): TrabalhoPago[] {
  const t = tags ?? [];
  if (!t.includes("pago")) return [];
  const pagos: TrabalhoPago[] = [];
  for (const tag of t) {
    if (!tag.startsWith("produto:")) continue;
    const slug = tag.slice("produto:".length);
    const nome = TRABALHOS_DA_ENTREGA[slug];
    if (nome !== undefined && !pagos.some((p) => p.slug === slug)) pagos.push({ slug, nome });
  }
  return pagos;
}

/**
 * O trabalho pago a entregar. Com mais de um pago, vale o mais recente em `produtosRecentes` (nomes do livro de
 * receita, do mais novo ao mais velho): a ordem das tags não diz qual veio por último. Medido em 29/12/2026: quem
 * comprou Abertura do Coração em 16/12 e Limpeza e Proteção em 28/12 recebia sempre o guia da Abertura, já entregue,
 * e a agente não começava a Limpeza. Sem nome reconhecido no livro, fica o primeiro das tags, como antes.
 */
export function trabalhoPagoDasTags(
  tags: readonly string[] | null | undefined,
  produtosRecentes: readonly (string | null)[] = [],
): TrabalhoPago | null {
  const pagos = trabalhosPagosDasTags(tags);
  for (const produto of produtosRecentes) {
    const doLivro = produto === null ? undefined : pagos.find((p) => p.slug === slugDoProduto(produto));
    if (doLivro !== undefined) return doLivro;
  }
  return pagos[0] ?? null;
}

/**
 * Produto do catálogo entregue NA CONVERSA: o guia dele é o material "Entregável: <nome do produto>", pelo mesmo
 * caminho dos trabalhos. Produto novo passa a ter entrega conduzida só com o material no acervo, sem código.
 */
export function guiaDoProdutoDoCatalogo(p: { nome: string; entrega: string } | null): TrabalhoPago | null {
  if (p === null || p.entrega !== "conversa") return null;
  const nome = p.nome.trim();
  return nome === "" ? null : { slug: nome, nome };
}

export interface TrechoDoConhecimento {
  content: string;
  source_name?: string | null | undefined;
}

export interface DepsDoGuia {
  buscar(query: string, topK: number): Promise<TrechoDoConhecimento[]>;
  /**
   * Lê os trechos de um material pelo NOME, na ordem do documento, sem busca por semelhança. É a reserva de
   * quando a busca não devolve nada (medido em 12/10/2026: o provedor de embeddings ficou sem crédito, a busca
   * falhou calada e quem pagou ficou sem o guia). `comecaCom` = o nome é um prefixo.
   */
  lerPorNome?(nome: string, comecaCom: boolean, limite: number): Promise<TrechoDoConhecimento[]>;
  /** Chamado quando a reserva por nome foi usada, ou quando nem ela trouxe o guia. */
  avisar?(msg: string): void;
}

/**
 * O que a agente sabe quando a pessoa PAGOU e o material de entrega não pôde ser carregado: a compra está
 * confirmada e ela não pode cobrar de novo nem inventar o passo a passo.
 */
export function blocoDaCompraConfirmadaSemGuia(trabalho: TrabalhoPago): string {
  return [
    "",
    "",
    `COMPRA CONFIRMADA PELO SISTEMA (a pessoa PAGOU "${trabalho.nome}". ${REGRA_DE_QUEM_PAGOU})`,
    `O material de entrega não pôde ser carregado neste turno. Responda SÓ: "Recebi seu pagamento, [primeiro nome]! Já estou separando o seu passo a passo e te mando em instantes." NÃO invente o passo a passo, os materiais nem as etapas do trabalho: quem entrega é o material, e ele chega no próximo turno.`,
  ].join("\n");
}

/**
 * Quem pagou SÓ A ENTRADA recebe a primeira etapa (a primeira noite); as outras chegam com o restante. Decisão do
 * dono, 30/11/2026: entregar o trabalho inteiro pela entrada deixava o restante sem razão para ser pago (medido:
 * entrada de R$ 50, as 3 noites feitas, R$ 80 para "dezembro"). O restante em aberto vem de `buscaRestanteCombinado`.
 */
export function blocoDaEntregaDaEntrada(restanteCents: number | null): string {
  if (restanteCents === null) return "";
  const r = reais(restanteCents);
  return [
    "",
    "",
    `ENTRADA PAGA, RESTANTE DE ${r} EM ABERTO (este bloco vale mais que o material de entrega neste turno)`,
    `- Ela pagou SÓ A ENTRADA. Entregue apenas a PRIMEIRA etapa (a primeira noite) do material, e acompanhe essa etapa.`,
    `- Quando ela disser que fez a primeira etapa, ou pedir a próxima: acolha o que ela contou e diga, uma vez e sem pressão, que a próxima noite e o fechamento do trabalho chegam quando o restante de ${r} for pago. Se ela quiser pagar agora, cobre o restante como o bloco RESTANTE EM ABERTO manda.`,
    `- NÃO passe a segunda nem a terceira etapa, nem as resuma, antes do restante pago. NÃO diga que o trabalho está fechado ou completo.`,
  ].join("\n");
}

const REGRA_DE_QUEM_PAGOU =
  "O pagamento já caiu e foi conferido pelo sistema: NÃO peça comprovante, NÃO pergunte se ela pagou nem por qual meio, NÃO diga que vai conferir, NÃO reenvie Pix, link ou boleto, NÃO repita o preço.";

/** Teto do bloco, em caracteres (~2.500 tokens). */
export const TETO_DO_GUIA = 9000;

const ehDeEntrega = (t: TrechoDoConhecimento): boolean => (t.source_name ?? "").startsWith("Entregável");

/** Teto próprio do acompanhamento: ele não disputa espaço com o guia do trabalho. */
export const TETO_DO_ACOMPANHAMENTO = 4000;

export function montarBlocoDoGuia(
  trabalho: TrabalhoPago,
  trechos: readonly string[],
  acompanhamento: readonly string[] = [],
): string {
  if (trechos.length === 0) return "";
  const guia = trechos.join("\n---\n").slice(0, TETO_DO_GUIA);
  const corpo =
    acompanhamento.length === 0
      ? guia
      : [
          guia,
          "---",
          `ACOMPANHAMENTO DEPOIS DO TRABALHO (só quando ela tiver terminado TODAS as etapas de "${trabalho.nome}" acima. Antes disso, não mencione. Uma etapa por vez, esperando ela dizer que fez; a última só quando ela chamar no dia marcado.)`,
          acompanhamento.join("\n---\n").slice(0, TETO_DO_ACOMPANHAMENTO),
        ].join("\n");
  return [
    "",
    "",
    `MATERIAL DE ENTREGA (a pessoa PAGOU "${trabalho.nome}"; entregue ESTE trabalho e nenhum outro. A compra está confirmada: não fale em confirmação nem em espera. ${REGRA_DE_QUEM_PAGOU})`,
    `ORDEM DA ENTREGA: (1) Se você ainda NÃO perguntou com quem ela mora, sua resposta é SÓ este molde: "Recebi seu pagamento, [primeiro nome]! Vou montar o seu trabalho de ${trabalho.nome} do jeito que cabe na sua casa e na sua rotina. Antes de eu montar, me conta: você mora sozinha ou com quem?" (2) Depois, UMA pergunta por mensagem até saber: criança, bicho ou asma em casa; se pode usar vela; quanto tempo tem à noite. (3) Só então monte a etapa 1 a partir do material abaixo, personalizada com o que ela contou. Uma etapa por vez, esperando ela dizer "pronto". Use só se a conversa for sobre a entrega ou o trabalho.`,
    "---",
    corpo,
  ].join("\n");
}

/**
 * O material de ACOMPANHAMENTO de um trabalho: o que vem DEPOIS das noites dele.
 *
 * É um material à parte, e não um capítulo do guia, por duas razões. A busca do guia traz um número
 * fixo de trechos: um guia que cresce passa a perder pedaços, e o que some é imprevisível. E o
 * acompanhamento é opcional por trabalho — quem não escreveu um não muda nada.
 *
 * O nome é a ligação: "Entregável: <Trabalho> — <qualquer coisa>". Sem cadastro, sem tela nova.
 */
export const prefixoDoAcompanhamento = (trabalho: TrabalhoPago): string => `Entregável: ${trabalho.nome} — `;

/** O material é de OUTRO trabalho (o guia dele ou o acompanhamento dele)? */
function ehDeOutroTrabalho(nomeDoMaterial: string, trabalho: TrabalhoPago): boolean {
  return Object.values(TRABALHOS_DA_ENTREGA).some(
    (n) => n !== trabalho.nome && (nomeDoMaterial === `Entregável: ${n}` || nomeDoMaterial.startsWith(`Entregável: ${n} — `)),
  );
}

/** Busca as regras gerais, o guia do trabalho pago e o acompanhamento dele, e monta o bloco. `""` = nada a injetar. */
export async function carregarGuiaDeEntrega(deps: DepsDoGuia, trabalho: TrabalhoPago): Promise<string> {
  let [regras, guia, depois] = await Promise.all([
    deps.buscar("Entregável: regras gerais e como montar o entregável personalizado", 4),
    deps.buscar(`Entregável: ${trabalho.nome}`, 6),
    deps.buscar(`${prefixoDoAcompanhamento(trabalho)}acompanhamento depois do trabalho`, 6),
  ]);
  // A busca não trouxe o guia do trabalho pago: lê o material pelo nome. A entrega de quem pagou não pode
  // depender de um provedor de busca estar de pé.
  if (!guia.some((t) => t.source_name === `Entregável: ${trabalho.nome}`) && deps.lerPorNome) {
    [regras, guia, depois] = await Promise.all([
      deps.lerPorNome("Entregável: regras gerais", true, 9),
      deps.lerPorNome(`Entregável: ${trabalho.nome}`, false, 8),
      deps.lerPorNome(prefixoDoAcompanhamento(trabalho), true, 6),
    ]);
    deps.avisar?.(guia.length > 0 ? "guia de entrega lido pelo nome: a busca não devolveu o material" : "guia de entrega não encontrado nem pelo nome");
  }
  const vistos = new Set<string>();
  const novo = (t: TrechoDoConhecimento): string | null => {
    const chave = t.content.trim();
    if (chave === "" || vistos.has(chave)) return null;
    vistos.add(chave);
    return chave;
  };

  const trechos: string[] = [];
  for (const t of [...regras, ...guia]) {
    const nome = t.source_name ?? "";
    // Do guia do trabalho pago, só o dele: outro "Entregável: …" traria o trabalho errado. E o
    // acompanhamento tem a sua própria vez, abaixo — aqui ele empurraria o guia para fora do teto.
    if (!ehDeEntrega(t) || ehDeOutroTrabalho(nome, trabalho) || nome.startsWith(prefixoDoAcompanhamento(trabalho))) continue;
    const chave = novo(t);
    if (chave !== null) trechos.push(chave);
  }

  const acompanhamento: string[] = [];
  for (const t of depois) {
    if (!(t.source_name ?? "").startsWith(prefixoDoAcompanhamento(trabalho))) continue;
    const chave = novo(t);
    if (chave !== null) acompanhamento.push(chave);
  }
  const bloco = montarBlocoDoGuia(trabalho, trechos, acompanhamento);
  return bloco !== "" ? bloco : blocoDaCompraConfirmadaSemGuia(trabalho);
}
