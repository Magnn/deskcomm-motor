/**
 * A LEITURA de métricas da plataforma de anúncios da Meta.
 *
 * Irmão de `conversions.ts`: os dois são os únicos arquivos do repo, fora de
 * `lib/channels/`, que podem escrever o nome do endpoint — e é por isso que
 * existem separados. Tudo que sabe o formato do fio mora aqui, e some daqui para
 * dentro se a plataforma mudar. Este arquivo NÃO cruza dados nem calcula
 * derivadas: isso é `tabela-de-campanhas.ts`, que é puro e testável sem rede.
 *
 * ─── O que foi VERIFICADO contra a API viva, e não suposto ──────────────────
 *
 * Sondagem de 2026-09-02 contra a v22.0, numa conta real. Cinco achados que
 * mudam o código e que nenhuma leitura de documentação teria entregado:
 *
 * 1. `results` e `cost_per_result` EXISTEM e são o caminho certo para a coluna
 *    "Resultado". Cada um traz um `indicator` dizendo QUAL ação a plataforma
 *    contou (`actions:onsite_conversion.messaging_conversation_started_7d`,
 *    `actions:offsite_conversion.fb_pixel_lead`). Isto substitui derivar o
 *    action_type do `objective` da campanha — que erraria em campanha com ad
 *    sets de objetivos diferentes, porque a plataforma resolve por ad set.
 *
 * 2. `video_3_sec_watched_actions` FOI REMOVIDO. Pedi-lo devolve erro 100
 *    ("is not valid for fields param"), e o erro derruba a resposta INTEIRA —
 *    não é um campo omitido, é a chamada perdida. Era o numerador clássico do
 *    Hook Rate.
 *
 * 3. `video_continuous_2_sec_watched_actions` é aceito e volta VAZIO mesmo em
 *    campanha com vídeo. Não serve de substituto: pedi-lo custa e não entrega.
 *
 * 4. Campos de vídeo em campanha SEM vídeo são simplesmente OMITIDOS da linha —
 *    não dão erro. Por isso pedimos todos sempre, numa chamada só, em vez de
 *    descobrir antes quais campanhas têm criativo em vídeo (o que exigiria
 *    varrer `/ads` + creatives de cada campanha: N+1 para o mesmo resultado).
 *
 * 5. Campanha sem veiculação no período volta SEM `cpm`, SEM `ctr`, SEM `cpc`, e
 *    com `results: [{ indicator: "…" }]` — indicador presente e `values`
 *    AUSENTE. Quatro das sete campanhas da conta sondada estavam assim. Um
 *    `results[0].values[0].value` estoura na maioria das linhas reais.
 *
 * ─── Cota ───────────────────────────────────────────────────────────────────
 *
 * A conta sondada respondeu `ads_api_access_tier: "development_access"`, que tem
 * cota baixa. Cada abertura da tela gasta 2 chamadas (campanhas + insights), e o
 * botão "Atualizar" gasta 2 de novo. Por isso o 613/17 é classificado como
 * `limite_de_chamadas` e ganha mensagem própria na tela, em vez de virar "erro
 * ao carregar" — o operador precisa saber que a espera resolve.
 */
import { VERSAO_PADRAO_DA_GRAPH } from "@/lib/graph-version";
import { logger } from "@/lib/logger";

import { appDoMetaAds } from "./login";
import { inspecionarToken } from "./token";
import type {
  ContaDeAnuncio,
  FalhaDeLeitura,
  ResultadoDeLeitura,
} from "../types";

/**
 * A MESMA versão que `conversions.ts` fixa, e pelo mesmo motivo: a instalação
 * não deve conviver com duas versões da mesma plataforma. Subir de versão é uma
 * mudança deliberada, feita num arquivo só (`lib/graph-version.ts`), depois de
 * reconferir os campos — a lição do achado 2 acima é justamente que campo
 * válido some entre versões.
 */
const VERSAO_DA_API = VERSAO_PADRAO_DA_GRAPH;

const TEMPO_LIMITE_MS = 20_000;

/**
 * Teto de páginas por leitura.
 *
 * `paging.next` vem da plataforma, e seguir um cursor alheio sem teto é um laço
 * infinito esperando um bug do outro lado. 20 páginas × 500 campanhas cobre
 * qualquer conta que caiba nesta tela; acima disso o problema é a tela, não o
 * limite.
 */
const MAXIMO_DE_PAGINAS = 20;

/**
 * Os campos de insight, no nível de campanha — os de sempre.
 *
 * `video_3_sec_watched_actions` NÃO está aqui, e não é esquecimento — ver o
 * achado 2 no cabeçalho. Acrescentá-lo de volta derruba a tela inteira.
 */
const CAMPOS_DE_INSIGHTS_BASE = [
  "campaign_id",
  "campaign_name",
  "spend",
  "impressions",
  "reach",
  "cpm",
  "ctr",
  "frequency",
  "cpc",
  "results",
  "cost_per_result",
  "video_play_actions",
  "video_thruplay_watched_actions",
];

/**
 * Os dois nomes que o Connect rate (issue #920) acrescentou — e de onde cada
 * número vem, porque a conta não é óbvia olhando a lista:
 *
 * O Connect rate usa `actions[landing_page_view]` (numerador) e
 * `inline_link_clicks` (denominador). O denominador não existia no payload que a
 * tela já pedia: `ctr` e `cpc` são razões e `cpc` conta cliques TOTAIS —
 * contagem de cliques no link não estava em campo nenhum. Os dois nomes novos
 * pegam carona na MESMA leitura de insights, então não há chamada nova.
 */
const CAMPOS_DO_CONNECT_RATE = ["actions", "inline_link_clicks"];

const CAMPOS_DE_INSIGHTS = [...CAMPOS_DE_INSIGHTS_BASE, ...CAMPOS_DO_CONNECT_RATE].join(",");

/**
 * O pedido de socorro: a MESMA leitura, sem os dois nomes novos.
 *
 * É com esta lista que `lerInsights` repete a chamada quando a plataforma recusa
 * um dos dois — o desfecho que já aconteceu nesta rota com
 * `video_3_sec_watched_actions` (achado 2 do cabeçalho) e que, sem a repetição,
 * derruba a tela INTEIRA: o payload de insights alimenta todas as colunas, não
 * só a nova.
 */
const CAMPOS_DE_INSIGHTS_SEM_CONNECT_RATE = CAMPOS_DE_INSIGHTS_BASE.join(",");

const CAMPOS_DE_CAMPANHA = ["id", "name", "status", "effective_status", "objective", "daily_budget"].join(",");

// ─────────────────────────────────────────────────────────────────────────────
// O formato do fio — tipos do que a plataforma devolve
// ─────────────────────────────────────────────────────────────────────────────

/** Métrica que vem como lista rotulada (`results`, `cost_per_result`). */
export interface MetricaIndicada {
  indicator?: string;
  /** AUSENTE quando a campanha não veiculou. Ver achado 5. */
  values?: { value?: string }[];
}

/** Métrica que vem como lista por action_type (`video_play_actions`, `actions`). */
export interface AcaoDaPlataforma {
  action_type?: string;
  value?: string;
}

/** Nome antigo, de quando só as métricas de vídeo usavam esta forma. */
export type AcaoDeVideo = AcaoDaPlataforma;

export interface LinhaDeInsightCrua {
  campaign_id?: string;
  campaign_name?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  cpm?: string;
  ctr?: string;
  frequency?: string;
  cpc?: string;
  results?: MetricaIndicada[];
  cost_per_result?: MetricaIndicada[];
  video_play_actions?: AcaoDaPlataforma[];
  video_thruplay_watched_actions?: AcaoDaPlataforma[];
  /** Lista de ações por `action_type` — é de onde sai `landing_page_view`. */
  actions?: AcaoDaPlataforma[];
  /** Cliques no link, como string. Ausente quando a campanha não recebeu clique. */
  inline_link_clicks?: string;
}

export interface CampanhaCrua {
  id?: string;
  name?: string;
  status?: string;
  effective_status?: string;
  objective?: string;
  /** Orçamento diário DA CAMPANHA, em centavos, como string. Ausente quando o orçamento é do conjunto. */
  daily_budget?: string;
}

interface RespostaPaginada<T> {
  data?: T[];
  paging?: { next?: string };
}

interface ErroGraph {
  error?: {
    code?: number;
    error_subcode?: number;
    message?: string;
    type?: string;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Classificação de erro
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Códigos de token. 190 é o genérico ("Invalid OAuth access token"); 102 é
 * sessão inválida; 463 é token expirado; 467 é token revogado. Todos pedem a
 * mesma coisa de quem opera: colar um token novo.
 */
const CODIGOS_DE_TOKEN = new Set([102, 190, 463, 467]);

/**
 * Códigos de permissão. 10 e 200 são "permissão negada"; 272 é conta fora do
 * alcance do token; 294 é falta de permissão de gestão. Token novo NÃO resolve
 * se ele for gerado com o mesmo escopo — a tela precisa citar `ads_read`.
 */
const CODIGOS_DE_PERMISSAO = new Set([10, 200, 272, 294]);

/**
 * Cota. 4 e 17 são limite de app/usuário, 32 é limite de página, 613 é
 * `Calls to this api have exceeded the rate limit`, e a família 80000-80004 é o
 * limite por caso de uso de negócio (o que o header
 * `x-business-use-case-usage` reporta).
 */
const CODIGOS_DE_COTA = new Set([4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004]);

export function classificarErroGraph(
  status: number,
  codigo: number | null,
): FalhaDeLeitura {
  if (codigo !== null) {
    if (CODIGOS_DE_TOKEN.has(codigo)) return "token_invalido";
    if (CODIGOS_DE_PERMISSAO.has(codigo)) return "permissao_insuficiente";
    if (CODIGOS_DE_COTA.has(codigo)) return "limite_de_chamadas";
    // 100 = campo/parâmetro inválido. NÃO é problema de quem opera: ou é bug
    // nosso, ou a plataforma removeu o campo da versão que pedimos — exatamente
    // o que aconteceu com `video_3_sec_watched_actions` entre a v21 e a v22.
    // Mandar o operador "tentar mais tarde" desperdiça o dia dele: o conserto é
    // um deploy.
    if (codigo === 100) return "campo_invalido";
  }
  // 5xx sem código conhecido é instabilidade do outro lado.
  if (status >= 500) return "transitorio";
  // 4xx que não casou com nada acima: tratado como token, que é a causa mais
  // provável e a única com ação clara para quem lê a tela.
  return status === 401 || status === 403 ? "token_invalido" : "transitorio";
}

// ─────────────────────────────────────────────────────────────────────────────
// O transporte
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET numa URL da Graph, seguindo `paging.next` até o fim.
 *
 * O token vai no HEADER, nunca na query string — mesma regra de `conversions.ts`
 * e do CLAUDE.md (anti-pattern 12): token em URL vaza para log de proxy e para o
 * breadcrumb do Sentry. `paging.next` VOLTA com o token embutido na query,
 * porque a plataforma o monta assim; por isso ele é reescrito antes de ser
 * seguido, e nunca registrado em log.
 */
async function buscarPaginado<T>(
  urlInicial: string,
  token: string,
  contexto: string,
  /** Como tirar os itens do corpo. Padrão: a lista em `data`. */
  itensDoCorpo: (corpo: RespostaPaginada<T>) => T[] = (corpo) => corpo.data ?? [],
): Promise<ResultadoDeLeitura<T[]>> {
  const acumulado: T[] = [];
  let url: string | null = urlInicial;
  let pagina = 0;

  while (url && pagina < MAXIMO_DE_PAGINAS) {
    pagina += 1;

    let resposta: Response;
    try {
      resposta = await fetch(url, {
        method: "GET",
        headers: { authorization: `Bearer ${token}` },
        // Sob demanda de verdade: a tela promete "Atualizar" e um cache aqui
        // devolveria número velho com cara de novo.
        cache: "no-store",
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      });
    } catch (erro) {
      return {
        ok: false,
        falha: "transitorio",
        detalhe: erro instanceof Error ? erro.message : "falha de rede",
      };
    }

    const texto = await resposta.text().catch(() => "");

    if (!resposta.ok) {
      let codigo: number | null = null;
      let mensagem = texto.slice(0, 400);
      try {
        const json = JSON.parse(texto) as ErroGraph;
        if (typeof json.error?.code === "number") codigo = json.error.code;
        if (json.error?.message) mensagem = json.error.message;
      } catch {
        // Corpo não-JSON num erro é gateway/WAF no meio. Fica o texto cru.
      }
      const falha = classificarErroGraph(resposta.status, codigo);
      // A mensagem da plataforma entra no log; o token, nunca — nem o `url`,
      // que a partir da segunda página o carrega na query.
      logger.warn("[ads.meta.insights] leitura recusada", {
        contexto,
        status: resposta.status,
        codigo,
        falha,
      });
      return { ok: false, falha, detalhe: mensagem };
    }

    let json: RespostaPaginada<T>;
    try {
      json = JSON.parse(texto) as RespostaPaginada<T>;
    } catch {
      return { ok: false, falha: "transitorio", detalhe: "resposta ilegível da plataforma" };
    }

    acumulado.push(...itensDoCorpo(json));
    url = json.paging?.next ?? null;
  }

  return { ok: true, dados: acumulado };
}

/**
 * Exportada, e não copiada: o endereço da Graph e a versão da API existem UMA
 * vez neste eixo. Uma segunda cópia em `hierarquia-do-anuncio.ts` sobreviveria à
 * próxima subida de versão sem ninguém notar — e a lição do achado 2 no
 * cabeçalho é justamente que campo válido some entre versões.
 */
export function montarUrl(caminho: string, parametros: Record<string, string>): string {
  const url = new URL(`https://graph.facebook.com/${VERSAO_DA_API}/${caminho}`);
  for (const [chave, valor] of Object.entries(parametros)) {
    url.searchParams.set(chave, valor);
  }
  return url.toString();
}

interface ContaCrua {
  account_id?: string;
  name?: string;
  currency?: string;
  account_status?: number;
}

const CAMPOS_DA_CONTA = "account_id,name,currency,account_status";

/**
 * As contas que o CONSENTIMENTO concedeu, lidas uma a uma pelo id.
 *
 * É o caminho do token de usuário do sistema (o que o "Login do Facebook para
 * Empresas" emite e que não expira): para ele `me/adaccounts` responde
 * `(#200) Missing Permissions` e `me/assigned_ad_accounts` responde 400 — os
 * dois medidos em produção. A lista do que foi concedido só existe em
 * `debug_token`, que exige a credencial do app.
 *
 * `null` = não há como perguntar (instalação sem o app, inspeção recusada ou
 * nenhuma conta concedida); quem chama fica com a recusa que já tinha.
 */
async function contasConcedidasAoToken(token: string, organizationId: string | null): Promise<ResultadoDeLeitura<ContaCrua[]> | null> {
  // Só o app que emitiu o token consegue inspecioná-lo: o da organização (0967).
  const app = await appDoMetaAds(organizationId);
  if (!app) return null;

  let ids: string[];
  try {
    ids = (await inspecionarToken({ appId: app.appId, appSecret: app.appSecret, token })).contasConcedidas;
  } catch (erro) {
    logger.warn("[ads.meta.insights] inspeção do token recusada", {
      detalhe: erro instanceof Error ? erro.message : String(erro),
    });
    return null;
  }
  if (ids.length === 0) return null;

  const contas: ContaCrua[] = [];
  for (const id of ids) {
    const no = await buscarPaginado<ContaCrua>(
      // Nó único: a resposta não tem `data`, então o campo pedido é a própria conta.
      montarUrl(`act_${id}`, { fields: CAMPOS_DA_CONTA }),
      token,
      "conta_concedida",
      (corpo) => [corpo as ContaCrua],
    );
    if (!no.ok) return no;
    contas.push(...no.dados);
  }
  return { ok: true, dados: contas };
}

/**
 * As contas de anúncio que o token alcança.
 *
 * Token de PESSOA (colado, ou do login comum) lista por `me/adaccounts`. Quando
 * essa aresta recusa por PERMISSÃO, o token pode ser de usuário do sistema, e a
 * lista passa a ser a do consentimento (`contasConcedidasAoToken`). Token
 * vencido, cota e instabilidade voltam como vieram: perguntar de outro jeito
 * gastaria cota para ouvir a mesma resposta.
 */
export async function listarContas(
  token: string,
  /** De quem é o token: escolhe o app que o inspeciona (0967). Nulo = o principal. */
  organizationId: string | null = null,
): Promise<ResultadoDeLeitura<ContaDeAnuncio[]>> {
  let resultado = await buscarPaginado<ContaCrua>(
    montarUrl("me/adaccounts", { fields: CAMPOS_DA_CONTA, limit: "200" }),
    token,
    "adaccounts",
  );
  if (!resultado.ok && resultado.falha === "permissao_insuficiente") {
    // Se não houver lista do consentimento, fica a recusa da PRIMEIRA: é ela que
    // descreve o caso comum (token de pessoa sem `ads_read`).
    const concedidas = await contasConcedidasAoToken(token, organizationId);
    if (concedidas !== null) resultado = concedidas;
  }
  if (!resultado.ok) return resultado;

  const contas = resultado.dados
    .filter((c): c is ContaCrua & { account_id: string } => Boolean(c.account_id))
    .map((c) => ({
      id: `act_${c.account_id}`,
      nome: c.name ?? c.account_id,
      moeda: c.currency ?? "BRL",
      status: typeof c.account_status === "number" ? c.account_status : 0,
    }));

  return { ok: true, dados: contas };
}

/**
 * As campanhas da conta, com `status` e `effective_status`.
 *
 * Chamada SEPARADA do insights, e não é escolha nossa: o endpoint de insights
 * não expõe estado de campanha. É por isso que a tela faz duas chamadas por
 * atualização, e é o que dobra o custo em cota.
 */
export async function lerCampanhas(
  token: string,
  contaId: string,
): Promise<ResultadoDeLeitura<CampanhaCrua[]>> {
  const url = montarUrl(`${encodeURIComponent(contaId)}/campaigns`, {
    fields: CAMPOS_DE_CAMPANHA,
    limit: "500",
  });
  return buscarPaginado<CampanhaCrua>(url, token, "campaigns");
}

/**
 * A frase que a tela mostra quando a coluna do Connect rate não veio.
 *
 * Sem nome de campo e sem jargão de propósito — e sem o motivo cru do
 * provedor, que é do log: quem olha o painel precisa saber que o número é
 * AUSENTE (não zero) e que o resto da tabela está de pé. O motivo, para quem
 * for investigar, está na linha de log que acompanha esta repetição.
 */
export const AVISO_DO_CONNECT_RATE_AUSENTE =
  "A plataforma não devolveu as métricas do Connect rate nesta leitura: a coluna ficou sem número (vazio não é zero) e o resto da tabela está completo.";

/**
 * Os insights do período, no nível de campanha.
 *
 * `time_range` com datas explícitas em vez de `date_preset`: o preset é resolvido
 * no fuso da CONTA, e a tela oferece um seletor de intervalo que precisa
 * corresponder exatamente ao que foi pedido.
 *
 * ─── A repetição sem os campos do Connect rate ──────────────────────────────
 *
 * Na v22.0 um nome inválido em `fields` devolve erro 100 e derruba a resposta
 * INTEIRA. Não é hipótese nesta rota: `video_3_sec_watched_actions` fez isso
 * (achado 2 do cabeçalho). E o payload de insights alimenta TODAS as colunas da
 * tabela, não só a coluna nova — então o desfecho de um nome que a plataforma
 * deixou de aceitar é a tela toda cair, sem nada que quem opera possa fazer: o
 * conserto é um deploy.
 *
 * O Connect rate (#920) acrescentou dois nomes, e com eles a chance desse
 * desfecho voltar. Daí a regra: erro de CAMPO INVÁLIDO ⇒ UMA repetição da mesma
 * leitura sem os dois nomes novos. A coluna fica "—" (a tela já sabe dizer que
 * não houve medição), as outras colunas continuam de pé, e a cota fica igual:
 * zero chamada a mais no caminho bom, uma no caminho em que hoje a tela morre.
 *
 * Nenhuma outra falha repete: token, permissão, cota e rede não melhoram com um
 * pedido diferente — e repetir cota gasta justamente o que está faltando.
 */
export async function lerInsights(
  token: string,
  contaId: string,
  de: string,
  ate: string,
): Promise<ResultadoDeLeitura<LinhaDeInsightCrua[]>> {
  const caminho = `${encodeURIComponent(contaId)}/insights`;
  const parametros = {
    level: "campaign",
    time_range: JSON.stringify({ since: de, until: ate }),
    limit: "500",
  };

  const leitura = await buscarPaginado<LinhaDeInsightCrua>(
    montarUrl(caminho, { ...parametros, fields: CAMPOS_DE_INSIGHTS }),
    token,
    "insights",
  );

  if (leitura.ok || leitura.falha !== "campo_invalido") return leitura;

  // O motivo CRU que a plataforma devolveu vai junto: é ele que separa "este
  // campo não existe mais nesta versão da Graph" (conserto é deploy) de "esta
  // conta não tem permissão para esta métrica" (conserto é token) — duas ações
  // diferentes para quem opera. `detalhe` não carrega token: o transporte o põe
  // no header e a URL de paginação é reescrita antes de qualquer log.
  logger.warn("[ads.meta.insights] campo inválido: repetindo sem os campos do Connect rate", {
    contexto: "insights",
    causa: leitura.falha,
    detalhe: leitura.detalhe,
  });

  const repetida = await buscarPaginado<LinhaDeInsightCrua>(
    montarUrl(caminho, { ...parametros, fields: CAMPOS_DE_INSIGHTS_SEM_CONNECT_RATE }),
    token,
    "insights",
  );

  // A repetição fecha a AÇÃO (a tela não morre) e a informação ABRE: sem esta
  // ressalva, a coluna vazia fica indistinguível de zero — trocaríamos um erro
  // visível por um erro invisível, que ninguém vai investigar.
  if (!repetida.ok) return repetida;
  return { ...repetida, aviso: AVISO_DO_CONNECT_RATE_AUSENTE };
}

// ─── Gasto por ANÚNCIO ─────────────────────────────────────────────────────

interface InsightDoAnuncioCru {
  spend?: string;
  impressions?: string;
  ad_name?: string;
  campaign_name?: string;
}

export interface GastoLidoDoAnuncio {
  gastoCents: number;
  impressoes: number;
  nome: string | null;
  campanha: string | null;
}

/** Quantas leituras correm ao mesmo tempo: o bastante para não demorar, pouco para não bater cota. */
const LEITURAS_EM_PARALELO = 8;

/**
 * O gasto de cada anúncio no período, lido PELO ID DO ANÚNCIO.
 *
 * Por que pelo anúncio, e não pela conta: uma operação costuma anunciar por várias contas, e o
 * contato só guarda o id do anúncio que o trouxe. Perguntar `<anuncio>/insights` responde sem
 * precisar saber de qual conta ele é — medido em 10/10/2026 numa instalação com a mesma oferta
 * espalhada em quatro contas, onde ler só a conta padrão mostrava metade do gasto.
 *
 * Anúncio que o token não alcança (outra empresa, conta sem consentimento) ou que não rodou no
 * período fica FORA do mapa: quem monta a tela trata ausência como "gasto desconhecido", nunca zero.
 * Anúncio que rodou e gastou zero devolve linha com zero — aí zero é zero.
 */
export async function lerGastoPorAnuncio(
  token: string,
  anuncios: readonly string[],
  de: string,
  ate: string,
  /** Quantos anúncios, no máximo, são perguntados UM A UM depois da leitura pelas contas. */
  tetoUmAUm = 60,
  /** De quem é o token (0967): escolhe o app que o inspeciona. Nulo = o principal. */
  organizationId: string | null = null,
): Promise<{ gastos: Map<string, GastoLidoDoAnuncio>; semLeitura: number; naoConsultados: number }> {
  const gastos = new Map<string, GastoLidoDoAnuncio>();
  let semLeitura = 0;
  const pedidos = [...new Set(anuncios)];
  const queremos = new Set(pedidos);

  const guardar = (id: string, linha: InsightDoAnuncioCru): void => {
    const gasto = Number(linha.spend);
    gastos.set(id, {
      gastoCents: Number.isFinite(gasto) && gasto > 0 ? Math.round(gasto * 100) : 0,
      impressoes: Number(linha.impressions) || 0,
      nome: linha.ad_name ?? null,
      campanha: linha.campaign_name ?? null,
    });
  };

  // 1) Pelas CONTAS que o token alcança: uma leitura por conta devolve todos os anúncios que
  // rodaram no período. Sem isto, quem tem mais anúncios que o teto de leituras um a um ficava com
  // metade do gasto em branco — medido em 10/10/2026: 146 anúncios, 60 lidos, 49% dos leads sem custo.
  // Falha aqui não é falha da tela: o passo 2 pergunta pelo anúncio.
  const contas = await listarContas(token, organizationId);
  if (contas.ok) {
    for (const conta of contas.dados) {
      const leitura = await buscarPaginado<InsightDoAnuncioCru & { ad_id?: string }>(
        montarUrl(`${encodeURIComponent(conta.id)}/insights`, {
          level: "ad",
          fields: "ad_id,spend,impressions,ad_name,campaign_name",
          time_range: JSON.stringify({ since: de, until: ate }),
          limit: "500",
        }),
        token,
        "gasto_por_anuncio_da_conta",
      );
      if (!leitura.ok) continue;
      for (const linha of leitura.dados) {
        if (linha.ad_id && queremos.has(linha.ad_id)) guardar(linha.ad_id, linha);
      }
    }
  }

  // 2) O que sobrou, pelo id do anúncio — conta que o token não lista, mas cujo anúncio ele lê.
  const sobra = pedidos.filter((id) => !gastos.has(id));
  const fila = sobra.slice(0, tetoUmAUm);
  const naoConsultados = sobra.length - fila.length;

  const ler = async (id: string): Promise<void> => {
    const leitura = await buscarPaginado<InsightDoAnuncioCru>(
      montarUrl(`${encodeURIComponent(id)}/insights`, {
        fields: "spend,impressions,ad_name,campaign_name",
        time_range: JSON.stringify({ since: de, until: ate }),
      }),
      token,
      "gasto_do_anuncio",
    );
    if (!leitura.ok) {
      semLeitura += 1;
      return;
    }
    const linha = leitura.dados[0];
    // Sem linha = o anúncio não teve entrega no período pedido. Não é zero medido: o lead pode ter
    // vindo de um clique de dias antes.
    if (linha) guardar(id, linha);
  };

  const trabalhadores = Array.from({ length: Math.min(LEITURAS_EM_PARALELO, fila.length) }, async () => {
    for (let id = fila.shift(); id !== undefined; id = fila.shift()) await ler(id);
  });
  await Promise.all(trabalhadores);
  return { gastos, semLeitura, naoConsultados };
}

/**
 * O gasto de UM anúncio no período, com a moeda da conta — para o painel da conversa, que pergunta por um
 * contato de cada vez. Uma chamada só, pelo id do anúncio: `lerGastoPorAnuncio` listaria todas as contas antes.
 *
 * `null` = a plataforma recusou a leitura. `{ gastoCents: 0 }` sem linha = o anúncio não teve entrega no período.
 */
export async function lerGastoDeUmAnuncio(
  token: string,
  anuncioId: string,
  de: string,
  ate: string,
): Promise<{ gastoCents: number; moeda: string | null; nome: string | null } | null> {
  const leitura = await buscarPaginado<InsightDoAnuncioCru & { account_currency?: string }>(
    montarUrl(`${encodeURIComponent(anuncioId)}/insights`, {
      fields: "spend,ad_name,account_currency",
      time_range: JSON.stringify({ since: de, until: ate }),
    }),
    token,
    "gasto_de_um_anuncio",
  );
  if (!leitura.ok) return null;
  const linha = leitura.dados[0];
  const gasto = Number(linha?.spend);
  return {
    gastoCents: Number.isFinite(gasto) && gasto > 0 ? Math.round(gasto * 100) : 0,
    moeda: linha?.account_currency ?? null,
    nome: linha?.ad_name ?? null,
  };
}

// ─── Anúncios da CONTA (resumo da tela) ───────────────────────────────────

/**
 * Os anúncios que rodaram na conta no período, com a campanha (pelo id) e o gasto. Uma leitura só
 * por período: o resumo soma por campanha e cruza com o funil do banco pelo id do anúncio.
 */
export async function lerAnunciosDaConta(
  token: string,
  contaId: string,
  de: string,
  ate: string,
): Promise<ResultadoDeLeitura<{ adId: string; nome: string | null; campanhaId: string | null; gastoCents: number }[]>> {
  const leitura = await buscarPaginado<{ ad_id?: string; ad_name?: string; campaign_id?: string; spend?: string }>(
    montarUrl(`${encodeURIComponent(contaId)}/insights`, {
      level: "ad",
      fields: "ad_id,ad_name,campaign_id,spend",
      time_range: JSON.stringify({ since: de, until: ate }),
      limit: "500",
    }),
    token,
    "anuncios_da_conta",
  );
  if (!leitura.ok) return leitura;
  return {
    ok: true,
    dados: leitura.dados
      .filter((l): l is typeof l & { ad_id: string } => Boolean(l.ad_id))
      .map((l) => {
        const gasto = Number(l.spend);
        return {
          adId: l.ad_id,
          nome: l.ad_name ?? null,
          campanhaId: l.campaign_id ?? null,
          gastoCents: Number.isFinite(gasto) && gasto > 0 ? Math.round(gasto * 100) : 0,
        };
      }),
  };
}

/**
 * Os conjuntos ATIVOS da conta com a meta de desempenho e o destino — o que a conferência de meta
 * (`lib/anuncio/conferencia-de-meta.ts`) julga. O insights não expõe `optimization_goal`; é leitura própria.
 */
export async function lerConjuntosAtivos(
  token: string,
  contaId: string,
): Promise<ResultadoDeLeitura<{ id: string; nome: string; campanhaId: string | null; meta: string | null; destino: string | null }[]>> {
  const leitura = await buscarPaginado<{ id?: string; name?: string; campaign_id?: string; optimization_goal?: string; destination_type?: string }>(
    montarUrl(`${encodeURIComponent(contaId)}/adsets`, {
      fields: "id,name,campaign_id,optimization_goal,destination_type",
      effective_status: JSON.stringify(["ACTIVE"]),
      limit: "500",
    }),
    token,
    "conjuntos_ativos",
  );
  if (!leitura.ok) return leitura;
  return {
    ok: true,
    dados: leitura.dados
      .filter((s): s is typeof s & { id: string } => Boolean(s.id))
      .map((s) => ({
        id: s.id,
        nome: s.name ?? s.id,
        campanhaId: s.campaign_id ?? null,
        meta: s.optimization_goal ?? null,
        destino: s.destination_type ?? null,
      })),
  };
}

/**
 * Os anúncios pedidos, lidos pela lista de anúncios da conta com filtro de id.
 *
 * Por que não `?ids=`: a Graph recusa o parâmetro a partir da v26.0 ("The ids query parameter is
 * deprecated in v26.0+", código 100 — medido em 15/12/2026), e a miniatura dos campeões saía em
 * branco desde a troca de versão sem ninguém notar, porque é enfeite e a falha vira mapa vazio.
 */
async function lerAnunciosPorId<T extends { id?: string }>(
  token: string,
  contaId: string,
  anuncios: readonly string[],
  campos: string,
  contexto: string,
): Promise<T[] | null> {
  const lidos: T[] = [];
  for (let i = 0; i < anuncios.length; i += 50) {
    const leitura = await buscarPaginado<T>(
      montarUrl(`${encodeURIComponent(contaId)}/ads`, {
        fields: `id,${campos}`,
        filtering: JSON.stringify([{ field: "ad.id", operator: "IN", value: anuncios.slice(i, i + 50) }]),
        limit: "100",
      }),
      token,
      contexto,
    );
    if (!leitura.ok) return null;
    lidos.push(...leitura.dados);
  }
  return lidos;
}

/**
 * A miniatura do criativo de cada anúncio. Enfeite: falha devolve mapa vazio e a tela mostra o
 * anúncio sem imagem.
 */
export async function lerMiniaturas(token: string, contaId: string, anuncios: readonly string[]): Promise<Map<string, string>> {
  const miniaturas = new Map<string, string>();
  if (anuncios.length === 0) return miniaturas;
  const lidos = await lerAnunciosPorId<{ id?: string; creative?: { thumbnail_url?: string } }>(token, contaId, anuncios, "creative{thumbnail_url}", "miniaturas");
  for (const a of lidos ?? []) {
    if (a.id && a.creative?.thumbnail_url) miniaturas.set(a.id, a.creative.thumbnail_url);
  }
  return miniaturas;
}

// ─── Gasto por IDADE e por HORA da conta ───────────────────────────────────

/** Por onde a plataforma quebra a conta: faixa de idade ou hora do dia no fuso da conta. */
export type QuebraDaConta = "idade" | "hora";

const CAMPO_DA_QUEBRA: Record<QuebraDaConta, string> = {
  idade: "age",
  hora: "hourly_stats_aggregated_by_advertiser_time_zone",
};

/** Conversa aberta no WhatsApp e compra que a plataforma atribuiu, como o Gerenciador as conta. */
const ACAO_CONVERSA = /^onsite_conversion\.messaging_conversation_started_7d$/;
// Sem `omni_purchase`: ele soma a compra do conjunto do número com a cópia dela no pixel (#748) e dobra a conta.
const ACAO_COMPRA = /^(onsite_conversion\.purchase|offsite_conversion\.fb_pixel_purchase)$/;

function maiorAcao(acoes: AcaoDaPlataforma[] | undefined, re: RegExp): number {
  // As duas leituras da compra (conjunto do número e pixel) são a MESMA venda: soma dobraria.
  return (acoes ?? []).filter((a) => a.action_type && re.test(a.action_type)).reduce((m, a) => Math.max(m, Number(a.value) || 0), 0);
}

export interface LinhaDaQuebra {
  /** "45-54", "65+" para idade; 0–23 (texto) para hora. */
  chave: string;
  gastoCents: number;
  conversas: number;
  compras: number;
}

/**
 * O gasto da conta no período quebrado por idade ou por hora, com as conversas e as compras que a
 * plataforma atribuiu. A plataforma não sabe quem pagou de verdade — é o lado dela, para pôr ao lado
 * do que o banco mediu (`fn_publico_e_momento`).
 */
export async function lerQuebraDaConta(
  token: string,
  contaId: string,
  de: string,
  ate: string,
  quebra: QuebraDaConta,
): Promise<ResultadoDeLeitura<LinhaDaQuebra[]>> {
  const campo = CAMPO_DA_QUEBRA[quebra];
  const leitura = await buscarPaginado<{ spend?: string; actions?: AcaoDaPlataforma[] } & Record<string, unknown>>(
    montarUrl(`${encodeURIComponent(contaId)}/insights`, {
      level: "account",
      breakdowns: campo,
      fields: "spend,actions",
      time_range: JSON.stringify({ since: de, until: ate }),
      limit: "100",
    }),
    token,
    `quebra_${quebra}`,
  );
  if (!leitura.ok) return leitura;
  return {
    ok: true,
    dados: leitura.dados
      .filter((l) => typeof l[campo] === "string")
      .map((l) => {
        const bruto = l[campo] as string;
        const gasto = Number(l.spend);
        return {
          // A hora vem como "18:00:00 - 18:59:59".
          chave: quebra === "hora" ? String(Number(bruto.slice(0, 2))) : bruto,
          gastoCents: Number.isFinite(gasto) && gasto > 0 ? Math.round(gasto * 100) : 0,
          conversas: maiorAcao(l.actions, ACAO_CONVERSA),
          compras: maiorAcao(l.actions, ACAO_COMPRA),
        };
      }),
  };
}

// ─── Anúncios com o que a PLATAFORMA diz ter vendido ───────────────────────

export interface AnuncioComCompras {
  adId: string;
  nome: string | null;
  campanhaId: string | null;
  campanha: string | null;
  gastoCents: number;
  /** Compras que a plataforma atribuiu ao anúncio. */
  comprasNaPlataforma: number;
  /** Valor dessas compras segundo a plataforma (`action_values`), para pôr ao lado da receita real. */
  receitaNaPlataformaCents: number;
}

/**
 * Os anúncios da conta num período — ou no período TODO (`"maximo"`) — com gasto, compras e valor
 * de compra que a plataforma atribuiu. O valor é o que ELA diz; a receita de verdade mora no banco
 * (`fn_resultado_por_anuncio`). A diferença entre os dois é atribuição perdida ou inventada.
 */
export async function lerAnunciosComCompras(
  token: string,
  contaId: string,
  periodo: { de: string; ate: string } | "maximo",
  /** Só estes anúncios. O período todo de uma conta antiga passa de 500 anúncios, em várias páginas. */
  soAnuncios?: readonly string[],
): Promise<ResultadoDeLeitura<AnuncioComCompras[]>> {
  if (soAnuncios && soAnuncios.length === 0) return { ok: true, dados: [] };
  const leitura = await buscarPaginado<{
    ad_id?: string; ad_name?: string; campaign_id?: string; campaign_name?: string; spend?: string;
    actions?: AcaoDaPlataforma[]; action_values?: AcaoDaPlataforma[];
  }>(
    montarUrl(`${encodeURIComponent(contaId)}/insights`, {
      level: "ad",
      fields: "ad_id,ad_name,campaign_id,campaign_name,spend,actions,action_values",
      ...(periodo === "maximo" ? { date_preset: "maximum" } : { time_range: JSON.stringify({ since: periodo.de, until: periodo.ate }) }),
      ...(soAnuncios ? { filtering: JSON.stringify([{ field: "ad.id", operator: "IN", value: soAnuncios }]) } : {}),
      limit: "500",
    }),
    token,
    periodo === "maximo" ? "anuncios_maximo" : "anuncios_com_compras",
  );
  if (!leitura.ok) return leitura;
  return {
    ok: true,
    dados: leitura.dados
      .filter((l): l is typeof l & { ad_id: string } => Boolean(l.ad_id))
      .map((l) => {
        const gasto = Number(l.spend);
        return {
          adId: l.ad_id,
          nome: l.ad_name ?? null,
          campanhaId: l.campaign_id ?? null,
          campanha: l.campaign_name ?? null,
          gastoCents: Number.isFinite(gasto) && gasto > 0 ? Math.round(gasto * 100) : 0,
          comprasNaPlataforma: maiorAcao(l.actions, ACAO_COMPRA),
          receitaNaPlataformaCents: Math.round(maiorAcao(l.action_values, ACAO_COMPRA) * 100),
        };
      }),
  };
}

/** A veiculação de cada anúncio (`ACTIVE`, `PAUSED`, `CAMPAIGN_PAUSED`…). Falha → mapa vazio. */
export async function lerVeiculacaoDosAnuncios(token: string, contaId: string, anuncios: readonly string[]): Promise<Map<string, string>> {
  const estados = new Map<string, string>();
  const lidos = await lerAnunciosPorId<{ id?: string; effective_status?: string }>(token, contaId, anuncios, "effective_status", "veiculacao_dos_anuncios");
  for (const a of lidos ?? []) if (a.id && a.effective_status) estados.set(a.id, a.effective_status);
  return estados;
}

/** Uma linha do histórico de atividades da conta, crua como a plataforma devolve. */
export interface AtividadeCrua {
  event_time?: string;
  event_type?: string;
  translated_event_type?: string;
  object_id?: string;
  object_name?: string;
  object_type?: string;
  actor_name?: string;
  application_name?: string;
  /** JSON em texto: `old_value`/`new_value` e o que mais o tipo de evento trouxer. */
  extra_data?: string;
}

/**
 * O histórico de atividades da conta desde um instante: quem mudou o quê (Gerenciador, um app como o
 * AcassIA, a própria plataforma), com o antes e o depois. É daqui que a linha do tempo do piloto sabe
 * que alguém pausou as campanhas — o painel não vê o que é feito fora dele.
 */
export async function lerAtividadesDaConta(token: string, contaId: string, desde: Date): Promise<ResultadoDeLeitura<AtividadeCrua[]>> {
  return buscarPaginado<AtividadeCrua>(
    montarUrl(`${encodeURIComponent(contaId)}/activities`, {
      fields: "event_time,event_type,translated_event_type,object_id,object_name,object_type,actor_name,application_name,extra_data",
      since: String(Math.floor(desde.getTime() / 1000)),
      limit: "200",
    }),
    token,
    "atividades_da_conta",
  );
}

// ─── Leitura do RELATÓRIO para baixar (`lib/relatorios-de-anuncio`) ────────────

/** O nível em que a plataforma soma as linhas. `account` = a conta inteira numa linha. */
export type NivelDoRelatorio = "account" | "campaign" | "adset" | "ad";

/** A quebra pedida junto: um dia por linha, ou idade e gênero, plataforma, hora do dia. */
export type QuebraDoRelatorio = "dia" | "idade_genero" | "plataforma" | "hora";

/** Uma linha de insights do relatório, crua como a plataforma devolve. */
export interface LinhaDoRelatorioCrua {
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
  date_start?: string;
  spend?: string;
  impressions?: string;
  /** Ausente na quebra por hora: a plataforma não calcula alcance por hora. */
  reach?: string;
  frequency?: string;
  clicks?: string;
  inline_link_clicks?: string;
  actions?: AcaoDaPlataforma[];
  action_values?: AcaoDaPlataforma[];
  video_play_actions?: AcaoDaPlataforma[];
  video_thruplay_watched_actions?: AcaoDaPlataforma[];
  age?: string;
  gender?: string;
  publisher_platform?: string;
  hourly_stats_aggregated_by_advertiser_time_zone?: string;
}

const IDS_DO_NIVEL: Record<NivelDoRelatorio, string[]> = {
  account: [],
  campaign: ["campaign_id", "campaign_name"],
  adset: ["campaign_id", "campaign_name", "adset_id", "adset_name"],
  ad: ["campaign_id", "campaign_name", "adset_id", "adset_name", "ad_id", "ad_name"],
};

const METRICAS_DO_RELATORIO = [
  "spend", "impressions", "reach", "frequency", "clicks", "inline_link_clicks",
  "actions", "action_values", "video_play_actions", "video_thruplay_watched_actions",
];

/**
 * Alcance e frequência são métricas de pessoa única e a plataforma recusa as duas na quebra por
 * hora (erro 100). Pedir sem elas ali é o que mantém a leitura de pé.
 */
const METRICAS_SEM_PESSOA_UNICA = METRICAS_DO_RELATORIO.filter((c) => c !== "reach" && c !== "frequency");

const CAMPO_DA_QUEBRA_DO_RELATORIO: Record<Exclude<QuebraDoRelatorio, "dia">, string> = {
  idade_genero: "age,gender",
  plataforma: "publisher_platform",
  hora: "hourly_stats_aggregated_by_advertiser_time_zone",
};

/**
 * Os insights do período num nível, com uma quebra opcional — a matéria-prima do relatório que o
 * cliente baixa. Uma chamada paginada por pedido; quem monta o relatório decide quantas faz.
 */
export async function lerInsightsDoRelatorio(
  token: string,
  contaId: string,
  de: string,
  ate: string,
  nivel: NivelDoRelatorio,
  quebra?: QuebraDoRelatorio,
): Promise<ResultadoDeLeitura<LinhaDoRelatorioCrua[]>> {
  const metricas = quebra === "hora" ? METRICAS_SEM_PESSOA_UNICA : METRICAS_DO_RELATORIO;
  const parametros: Record<string, string> = {
    level: nivel,
    fields: [...IDS_DO_NIVEL[nivel], ...metricas].join(","),
    time_range: JSON.stringify({ since: de, until: ate }),
    limit: "500",
  };
  if (quebra === "dia") parametros.time_increment = "1";
  else if (quebra) parametros.breakdowns = CAMPO_DA_QUEBRA_DO_RELATORIO[quebra];
  return buscarPaginado<LinhaDoRelatorioCrua>(
    montarUrl(`${encodeURIComponent(contaId)}/insights`, parametros),
    token,
    `relatorio_${nivel}${quebra ? `_${quebra}` : ""}`,
  );
}

/** Nome, moeda e fuso da conta — o cabeçalho do relatório. */
export async function lerDadosDaConta(
  token: string,
  contaId: string,
): Promise<ResultadoDeLeitura<{ nome: string | null; moeda: string | null; fuso: string | null }>> {
  const leitura = await buscarPaginado<{ name?: string; currency?: string; timezone_name?: string }>(
    montarUrl(encodeURIComponent(contaId), { fields: "name,currency,timezone_name" }),
    token,
    "dados_da_conta",
    // Nó único: a resposta é a própria conta, sem `data`.
    (corpo) => [corpo as { name?: string; currency?: string; timezone_name?: string }],
  );
  if (!leitura.ok) return leitura;
  const conta = leitura.dados[0];
  return { ok: true, dados: { nome: conta?.name ?? null, moeda: conta?.currency ?? null, fuso: conta?.timezone_name ?? null } };
}

/** O criativo de um anúncio: o que o relatório usa para mostrar e juntar as peças. */
export interface CriativoDoAnuncio {
  criativoId: string | null;
  miniatura: string | null;
  imagem: string | null;
  permalink: string | null;
  titulo: string | null;
  texto: string | null;
}

/**
 * O criativo de cada anúncio pedido. Enfeite do relatório: falha devolve mapa vazio, e as peças
 * saem sem imagem, cada anúncio na sua.
 */
export async function lerCriativosDosAnuncios(
  token: string,
  contaId: string,
  anuncios: readonly string[],
): Promise<Map<string, CriativoDoAnuncio>> {
  const criativos = new Map<string, CriativoDoAnuncio>();
  if (anuncios.length === 0) return criativos;
  const lidos = await lerAnunciosPorId<{
    id?: string;
    creative?: { id?: string; thumbnail_url?: string; image_url?: string; instagram_permalink_url?: string; title?: string; body?: string };
  }>(
    token,
    contaId,
    anuncios,
    // Sem o tamanho, a Graph devolve a miniatura em 64×64 (medido em 20/12/2026), borrada no PDF.
    "creative.thumbnail_width(480).thumbnail_height(480){id,thumbnail_url,image_url,instagram_permalink_url,title,body}",
    "criativos_do_relatorio",
  );
  for (const a of lidos ?? []) {
    if (!a.id) continue;
    criativos.set(a.id, {
      criativoId: a.creative?.id ?? null,
      miniatura: a.creative?.thumbnail_url ?? null,
      imagem: a.creative?.image_url ?? null,
      permalink: a.creative?.instagram_permalink_url ?? null,
      titulo: a.creative?.title ?? null,
      texto: a.creative?.body ?? null,
    });
  }
  return criativos;
}

/**
 * A curva de retenção de cada anúncio de vídeo: `video_play_curve_actions` devolve, por anúncio, a
 * porcentagem de quem deu play que ainda assistia em cada ponto (o primeiro é 100). Conferido na conta
 * da Cigana em 20/12/2026: 22 pontos por anúncio; anúncio de imagem volta sem o campo.
 */
export interface LinhaDeRetencaoCrua {
  ad_id?: string;
  ad_name?: string;
  spend?: string;
  video_play_actions?: AcaoDaPlataforma[];
  video_play_curve_actions?: Array<{ action_type?: string; value?: number[] }>;
}

export async function lerCurvasDeRetencao(
  token: string,
  contaId: string,
  de: string,
  ate: string,
): Promise<ResultadoDeLeitura<LinhaDeRetencaoCrua[]>> {
  return buscarPaginado<LinhaDeRetencaoCrua>(
    montarUrl(`${encodeURIComponent(contaId)}/insights`, {
      level: "ad",
      fields: "ad_id,ad_name,spend,video_play_actions,video_play_curve_actions",
      time_range: JSON.stringify({ since: de, until: ate }),
      limit: "500",
    }),
    token,
    "curvas_de_retencao",
  );
}
