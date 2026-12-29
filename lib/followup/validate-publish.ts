import { valorEmCentavos } from '@/lib/moeda/valor-em-centavos';
import { eventoDoNo } from '@/lib/plataformas-de-anuncio/evento-do-no';
import type { ConteudoItemType, FlowGraph, FlowEdge, FlowNode, NodeType } from './graph-schema';
import type { FollowupFlowSurface } from './api-schemas';
import type { AgenteCitado } from './agentes-citados';
import { AGENT_NODE_UNSET_ID, PERGUNTA_SEM_PRAZO_MS, nodeBranches, prazoDaPerguntaMs } from './graph-schema';
import { eventoCaktoDoInicio, eventoWhatsappDoInicio, normalizarParaGatilho } from './gatilho-do-inicio';
import { rotuloDoRamo } from './rotulo-do-ramo';
import { saidasComMaisDeUmaLinha } from './uma-linha-por-saida';
import { TIPOS_DE_ITEM_DE_CONTEUDO, type NomesDeValor } from './vocabulario';
import { assertSafeOutboundUrl } from '@/lib/automation/outbound-url';
import { parseDialablePhone } from '@/lib/messaging/contact-card';

/**
 * Structural publish validator for follow-up flow graphs.
 * Checks are purely structural (reachability, coverage, cycles) — no DB access.
 * What only the database knows (which stages exist) arrives injected through
 * `ContextoDoPublish`, so this stays a pure function.
 */

export const PUBLISH_ERROR_CODES = [
  'no_trigger',
  'multiple_triggers',
  'unreachable_node',
  'no_end_path',
  'missing_class_edge',
  'missing_branch_edge',
  'missing_no_reply_edge',
  'missing_always_fallback',
  'empty_check_value',
  'check_value_not_number',
  'check_stage_not_found',
  'check_stage_archived',
  'grace_too_short',
  'long_wait_needs_template',
  'immune_wait_too_short',
  'cycle_without_wait',
  'max_steps_exceeded',
  'no_fora_da_superficie',
  'roteiro_ramificado',
  'campo_repetido',
  'no_em_construcao',
  'agente_nao_escolhido',
  'agente_indisponivel',
  'item_de_conteudo_em_construcao',
  'conteudo_so_pausas',
  'contato_com_telefone_invalido',
  'figurinha_fora_do_formato',
  'midia_sem_arquivo',
  'midia_com_link_invalido',
  'saida_com_mais_de_uma_linha',
  'inicio_com_origem_em_construcao',
  'inicio_sem_palavra_chave',
  'no_incompleto',
] as const;
export type PublishErrorCode = (typeof PUBLISH_ERROR_CODES)[number];

export type PublishValidationError = {
  node_id: string | null;
  code: PublishErrorCode;
  message: string;
  /** Qual saída do nó ficou descoberta — o editor ancora o aviso na bolinha certa, não no nó inteiro. */
  branch_id?: string;
};

export type PublishValidationResult =
  | { ok: true }
  | { ok: false; errors: PublishValidationError[] };

/**
 * O que só o banco sabe, lido por quem chama (a rota de publish). Ausente, a
 * conferência que depende dele não roda — nunca adivinha.
 */
export interface ContextoDoPublish {
  /** Etapas da organização por `stage_id`, com o nome como a tela mostra («Etapa · Funil»). */
  etapas?: ReadonlyMap<string, { nome: string; arquivada: boolean }>;
  /** Superfície do pointer. Ausente = follow-up (o que a coluna tem por padrão). */
  surface?: FollowupFlowSurface;
  /** Os agentes citados pelos nós "Agente de IA", por `agent_id` (`carregaAgentesCitados`). Ausente, a conferência de existência não roda. */
  agentes?: ReadonlyMap<string, AgenteCitado>;
  /** A conta de cobrança da organização está conectada e ligada? Ausente, a conferência não roda — nunca adivinha. */
  cobranca?: { pronta: boolean };
}

/**
 * Tipos de nó que o esquema já conhece mas cujo MOTOR ainda não existe. O publish os RECUSA, com o motivo
 * verdadeiro, em vez de deixar publicar um fluxo cujo passo falharia em toda inscrição. Ficam fora de
 * `NOS_DA_SUPERFICIE` de propósito: a paleta do editor é derivada dela, e a tela não oferece o que o motor não
 * roda. Quando o motor entra, o tipo sai desta lista e entra lá — nessa ordem, no mesmo PR.
 */
export const NOS_EM_CONSTRUCAO: readonly NodeType[] = ['agent', 'google_sheets', 'execute_code'];

/** Por que cada caixa em construção não roda — o erro que a pessoa lê no editor, com o caminho que funciona. */
const MOTIVO_EM_CONSTRUCAO: Partial<Record<NodeType, string>> = {
  agent: 'o motor do Agente de IA está em construção',
  google_sheets: 'o motor do Google Sheets está em construção',
  execute_code: 'o motor de execução de código está em construção',
};

/**
 * Mesma doutrina do `NOS_EM_CONSTRUCAO` acima, um degrau mais fundo: o nó
 * "Ação" já roda (`node-handlers.ts` sempre soube enfileirar o turno), mas
 * dentro do modo `content` nem todo TIPO de item tem motor de envio ainda —
 * a lista abaixo é a dos tipos que o schema aceita mas o motor
 * (`lib/agent-engine/agent/followup-turn.ts`) ainda não sabe enviar. Publicar
 * um fluxo com um deles seria publicar um passo que o motor pula em silêncio.
 *
 * Hoje está VAZIA: o motor envia todos os tipos do schema (texto, imagem,
 * vídeo, áudio, documento, contato, figurinha, pausa). A lista e a guarda ficam
 * de pé para o próximo tipo novo: ele entra aqui com o schema e sai no PR que
 * ensinar o envio.
 */
export const TIPOS_DE_ITEM_DE_CONTEUDO_EM_CONSTRUCAO: readonly ConteudoItemType[] = [];

/**
 * Os tipos de nó que cada superfície EXECUTA. É a mesma lista que a paleta do
 * editor oferece: o que um motor não sabe rodar, a tela não deixa pôr.
 *
 * O roteiro de atendimento (`lib/followup/atendimento.ts`) percorre só
 * início → pergunta/skill → fim, em linha. O relógio do follow-up nunca vê
 * `collect`/`skill` — no motor dele, os dois são passagem (`node-handlers.ts`),
 * e publicar um fluxo de retomada com pergunta seria fluxo com passo mudo.
 * Na prova prática do #1130 a paleta do roteiro oferecia seis caixas que o motor
 * recusava em silêncio; a recusa aqui é o erro que a pessoa lê no editor.
 */
export const NOS_DA_SUPERFICIE: Record<FollowupFlowSurface, readonly NodeType[]> = {
  // Lote 1 (aditivo): os 5 nós novos ao final são do relógio do follow-up,
  // como condition/ai_classify/action — não do roteiro de atendimento
  // (que segue início → pergunta/skill → fim, em linha, sem ramificação).
  followup: [
    'trigger',
    'wait',
    'condition',
    'ai_classify',
    'match_reply',
    'menu',
    'attendant_route',
    'repeat',
    'action',
    'end',
    'collect',
    'ab_split',
    'ai_generic',
    'api_call',
    'notify_agent',
    'add_note',
    'pix_payment',
    'payment_gateway',
    'whatsapp_template',
    'meta_pixel',
    'voice_studio',
  ],
  crm_automation: [
    'trigger',
    'wait',
    'condition',
    'ai_classify',
    'match_reply',
    'menu',
    'attendant_route',
    'repeat',
    'action',
    'end',
    'collect',
    'ab_split',
    'ai_generic',
    'api_call',
    'notify_agent',
    'add_note',
    'pix_payment',
    'payment_gateway',
    'whatsapp_template',
    'meta_pixel',
    'voice_studio',
  ],
  atendimento: ['trigger', 'collect', 'skill', 'end'],
};

/** Regras do roteiro de atendimento que o grafo sozinho não carrega. */
function validarSuperficie(graph: FlowGraph, surface: FollowupFlowSurface, errors: PublishValidationError[]): void {
  const permitidos = new Set<NodeType>(NOS_DA_SUPERFICIE[surface]);
  for (const n of [...graph.nodes].sort(byId)) {
    if (NOS_EM_CONSTRUCAO.includes(n.type)) {
      errors.push({
        node_id: n.id,
        code: 'no_em_construcao',
        message: `A caixa "${n.label}" ainda não roda: ${MOTIVO_EM_CONSTRUCAO[n.type] ?? 'o motor desta caixa está em construção'}. Ela não pode ser publicada.`,
      });
      continue;
    }
    if (!permitidos.has(n.type)) {
      errors.push({
        node_id: n.id,
        code: 'no_fora_da_superficie',
        message:
          surface === 'atendimento'
            ? `A caixa "${n.label}" não é de roteiro de atendimento — use Pergunta, Skill e Fim.`
            : `A caixa "${n.label}" é de roteiro de atendimento e não roda num follow-up.`,
      });
    }
  }
  if (surface !== 'atendimento') return;

  const saidas = new Map<string, number>();
  for (const e of graph.edges) {
    saidas.set(e.source, (saidas.get(e.source) ?? 0) + 1);
    if (e.condition.type !== 'always') {
      errors.push({
        node_id: e.source,
        code: 'roteiro_ramificado',
        message: 'No roteiro de atendimento as caixas são ligadas direto, sem condição.',
      });
    }
  }
  for (const [origem, n] of [...saidas.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (n > 1) {
      errors.push({
        node_id: origem,
        code: 'roteiro_ramificado',
        message: 'O roteiro de atendimento segue uma linha só: cada caixa liga em uma próxima.',
      });
    }
  }
  const chaves = new Map<string, string>();
  for (const n of [...graph.nodes].sort(byId)) {
    if (n.type !== 'collect') continue;
    const dona = chaves.get(n.config.key);
    if (dona !== undefined) {
      errors.push({
        node_id: n.id,
        code: 'campo_repetido',
        message: `O campo "${n.config.key}" já é perguntado em outra caixa — cada pergunta grava um campo diferente.`,
      });
    } else {
      chaves.set(n.config.key, n.id);
    }
  }
}

const LONG_WAIT_THRESHOLD_MS = 86_400_000; // 24h
const MIN_CYCLE_WAIT_MS = 300_000; // 5min
/**
 * Quantas caixas cabem em sequência no caminho mais longo. Era 30, e um funil de leitura com fotos e áudios
 * (cada caixa de conteúdo leva até 5 itens) passou disso com 31 — medido em 12/10/2026, o dono montou o fluxo e
 * não conseguiu publicar. O teto existe para o fluxo caber no teto de passos do motor (`MAX_STEPS` em
 * `engine.ts`), que conta de 2 a 3 passos por caixa: os dois sobem juntos.
 */
const MAX_PATH_STEPS = 60;

function waitMs(config: Extract<FlowNode, { type: 'wait' }>['config']): number {
  return config.mode === 'fixed' ? config.duration_ms : config.max_ms;
}

/** A wait node whose duration meets the 5min floor required to break a cycle. */
function isSufficientWaitNode(node: FlowNode): boolean {
  // O agente no comando espera a pessoa por `silencio_minutos` (piso 5 min no schema) antes de sair por silêncio.
  if (node.type === 'agent') return true;
  // "Repetir" tem teto de voltas (1 a 20): o laço dele é FINITO por construção, que é
  // tudo o que esta regra existe para garantir. Exigir uma espera de 5 min dentro de
  // cada volta recusava o uso mais comum da caixa.
  if (node.type === 'repeat') return true;
  if (node.type === 'match_reply' || node.type === 'menu' || node.type === 'ai_classify') {
    return node.config.grace_timeout_ms >= MIN_CYCLE_WAIT_MS;
  }
  // A Pergunta espera o prazo configurado (ou 30 dias) — sempre acima do piso.
  if (node.type === 'collect') return (prazoDaPerguntaMs(node.config) ?? PERGUNTA_SEM_PRAZO_MS) >= MIN_CYCLE_WAIT_MS;
  if (node.type === 'attendant_route') return node.config.max_wait_minutes * 60_000 >= MIN_CYCLE_WAIT_MS;
  if (node.type !== 'wait') return false;
  return node.config.mode === 'fixed'
    ? node.config.duration_ms >= MIN_CYCLE_WAIT_MS
    : node.config.min_ms >= MIN_CYCLE_WAIT_MS;
}

function buildOutEdges(edges: FlowEdge[]): Map<string, FlowEdge[]> {
  const map = new Map<string, FlowEdge[]>();
  for (const edge of edges) {
    const list = map.get(edge.source);
    if (list) list.push(edge);
    else map.set(edge.source, [edge]);
  }
  return map;
}

/**
 * Tarjan strongly-connected-components. Returned components are in the
 * algorithm's natural finishing order, which is the REVERSE of a topological
 * order of the condensation DAG (a component finishes only after every
 * component reachable from it has already finished). Callers that need a
 * source-to-sink sweep should iterate the result back-to-front.
 */
function stronglyConnectedComponents(
  nodeIds: string[],
  outEdges: Map<string, FlowEdge[]>
): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const components: string[][] = [];

  function strongconnect(v: string) {
    indices.set(v, index);
    lowlink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    for (const edge of outEdges.get(v) ?? []) {
      const w = edge.target;
      if (!indices.has(w)) {
        strongconnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      components.push(component);
    }
  }

  for (const id of nodeIds) {
    if (!indices.has(id)) strongconnect(id);
  }
  return components;
}

/**
 * Whether a component (as returned by stronglyConnectedComponents) is an
 * actual cycle in `outEdges`: more than one node, or a single node with a
 * self-loop.
 */
function isCycleComponent(component: string[], outEdges: Map<string, FlowEdge[]>): boolean {
  if (component.length > 1) return true;
  const onlyId = component[0]!; // Tarjan never yields an empty component
  return (outEdges.get(onlyId) ?? []).some((e) => e.target === onlyId);
}

/**
 * SCC condensation + topological forward sweep from the trigger, computing —
 * per component reachable from it — the MAX accumulated wait (fixed ->
 * duration_ms, smart -> max_ms) and MAX accumulated step count over any path
 * from the trigger. A component's own internal wait/step total is counted
 * once no matter how many original-graph cycles loop inside it (implements
 * "cycles count 1 iteration"). Polynomial (O(V+E)): no per-path enumeration,
 * so branching/reconverging DAGs can't blow it up.
 *
 * ponytail: dentro de um SCC multi-ramo o total soma TODOS os waits/nós do
 * componente — upper bound conservador (nunca aceita grafo ruim; pode gerar
 * 422 a mais num SCC com sub-loops independentes). Máximo exato por caminho
 * simples é NP-difícil; upgrade só se 422 falso-positivo aparecer na prática.
 */
function analyzeCondensedPaths(
  startId: string,
  nodes: FlowNode[],
  nodesById: Map<string, FlowNode>,
  outEdges: Map<string, FlowEdge[]>
): { longWaitNodeIds: Set<string>; maxStepsExceeded: boolean } {
  const longWaitNodeIds = new Set<string>();
  let maxStepsExceeded = false;

  const components = stronglyConnectedComponents(
    nodes.map((n) => n.id),
    outEdges
  );
  const componentIndexById = new Map<string, number>();
  components.forEach((comp, idx) => comp.forEach((id) => componentIndexById.set(id, idx)));

  const waitWeight = components.map((comp) =>
    comp.reduce((sum, id) => {
      const node = nodesById.get(id);
      return node && node.type === 'wait' ? sum + waitMs(node.config) : sum;
    }, 0)
  );
  const stepWeight = components.map((comp) => comp.length);

  const condOut = new Map<number, Set<number>>();
  for (const edgeList of outEdges.values()) {
    for (const edge of edgeList) {
      const cu = componentIndexById.get(edge.source);
      const cv = componentIndexById.get(edge.target);
      if (cu === undefined || cv === undefined || cu === cv) continue;
      const succs = condOut.get(cu);
      if (succs) succs.add(cv);
      else condOut.set(cu, new Set([cv]));
    }
  }

  const startComp = componentIndexById.get(startId);
  if (startComp === undefined) return { longWaitNodeIds, maxStepsExceeded };

  const arriveWait = new Map<number, number>([[startComp, 0]]);
  const arriveSteps = new Map<number, number>([[startComp, 0]]);

  // components[] is in reverse-topological (Tarjan finishing) order; walking
  // it back-to-front visits every predecessor component before its successors.
  for (let idx = components.length - 1; idx >= 0; idx--) {
    const arrivedWait = arriveWait.get(idx);
    if (arrivedWait === undefined) continue; // not reachable from the trigger
    const arrivedSteps = arriveSteps.get(idx)!;

    const totalWait = arrivedWait + waitWeight[idx]!;
    const totalSteps = arrivedSteps + stepWeight[idx]!;

    if (totalSteps > MAX_PATH_STEPS) maxStepsExceeded = true;

    for (const id of components[idx]!) {
      const node = nodesById.get(id);
      if (
        node &&
        node.type === 'action' &&
        node.config.mode === 'ai_message' &&
        !node.config.fallback_template_id &&
        totalWait >= LONG_WAIT_THRESHOLD_MS
      ) {
        longWaitNodeIds.add(id);
      }
    }

    for (const succ of condOut.get(idx) ?? []) {
      arriveWait.set(succ, Math.max(arriveWait.get(succ) ?? -Infinity, totalWait));
      arriveSteps.set(succ, Math.max(arriveSteps.get(succ) ?? -Infinity, totalSteps));
    }
  }

  return { longWaitNodeIds, maxStepsExceeded };
}

function byId(a: { id: string }, b: { id: string }): number {
  return a.id.localeCompare(b.id);
}


/**
 * Uma regra de condição que não pode decidir nada. O rascunho aceita todas estas
 * formas — trabalho pela metade precisa salvar —, mas publicada cada uma é uma
 * saída que nunca é tomada ou que é tomada sempre, com cara de regra pronta:
 * - valor vazio: `eq` nunca casa e `neq` sempre casa;
 * - passos que não é número: maior/menor nunca é verdadeiro;
 * - etapa que não é `stage_id` de etapa ativa: o motor compara o id, então o
 *   nome digitado ("PAGO", fluxo anterior ao seletor) nunca casa, e etapa
 *   arquivada não tem negócio nenhum dentro.
 * Vale nos DOIS modos do nó: nenhuma destas formas funciona em fluxo antigo
 * também, então recusá-las não reprova nada que esteja decidindo de verdade.
 */
function conferirRegras(
  node: Extract<FlowNode, { type: 'condition' }>,
  contexto: ContextoDoPublish,
  errors: PublishValidationError[]
): void {
  node.config.checks.forEach((check, i) => {
    const regra = `Regra ${i + 1}`;
    const ancora = {
      node_id: node.id,
      ...(node.config.branching === 'per_check' && check.id !== undefined ? { branch_id: check.id } : {}),
    };
    const valor = String(check.value).trim();

    if (valor === '') {
      errors.push({ ...ancora, code: 'empty_check_value', message: `${regra} sem valor: preencha ou remova a regra.` });
      return;
    }
    // A pergunta é "o motor consegue comparar isto?", não "é inteiro?": ele
    // compara passos como número, e um valor que vira número (inclusive escrito
    // como texto) decide de verdade. Recusar 2.5 seria recusar o que funciona.
    if (check.field === 'steps_taken' && !Number.isFinite(Number(valor))) {
      errors.push({
        ...ancora,
        code: 'check_value_not_number',
        message: `${regra}: “${valor}” não é um número de passos.`,
      });
      return;
    }
    if (check.field !== 'lead_stage' || contexto.etapas === undefined) return;

    const etapa = contexto.etapas.get(valor);
    if (etapa === undefined) {
      errors.push({
        ...ancora,
        code: 'check_stage_not_found',
        // Id que não existe mais não vira texto de tela; o nome digitado à mão,
        // sim — é a única pista de qual regra a pessoa escreveu.
        message: UUID_RX.test(valor)
          ? `${regra}: a etapa escolhida não existe mais — escolha a etapa na lista.`
          : `${regra}: “${valor}” não é uma etapa do funil — escolha a etapa na lista.`,
      });
      return;
    }
    if (etapa.arquivada) {
      errors.push({
        ...ancora,
        code: 'check_stage_archived',
        // "está arquivada" é o que o banco disse; "nenhum negócio fica nela" era
        // afirmação que o produto NÃO garante (mover um lead de volta não é barrado).
        message: `${regra}: a etapa “${etapa.nome}” foi arquivada e não está mais no quadro — escolha uma etapa ativa.`,
      });
    }
  });
}

/**
 * O nó "Ação" no modo Conteúdo: cada item precisa ter motor de envio pronto.
 * Ver `TIPOS_DE_ITEM_DE_CONTEUDO_EM_CONSTRUCAO`. Roda pra QUALQUER superfície
 * (não só follow-up) — o roteiro de atendimento também usa `action`.
 */
function validarItensDeConteudo(graph: FlowGraph, errors: PublishValidationError[]): void {
  const emConstrucao = new Set<ConteudoItemType>(TIPOS_DE_ITEM_DE_CONTEUDO_EM_CONSTRUCAO);
  for (const node of [...graph.nodes].sort(byId)) {
    if (node.type !== 'action' || node.config.mode !== 'content') continue;
    for (const [i, item] of node.config.items.entries()) {
      // Telefone que o canal não disca: o envio recusaria em TODA inscrição (422
      // do handler), e o motor trataria como falha passageira e tentaria de novo.
      // Mesma régua do envio manual (`parseDialablePhone`), cobrada aqui.
      // Telefone com variável (`{{telefone}}`) só existe na hora do envio: não dá
      // para conferir aqui, e o motor pula o cartão se ela vier vazia.
      if (item.type === 'contact' && !item.phone_number.includes('{{') && parseDialablePhone(item.phone_number) === null) {
        errors.push({
          node_id: node.id,
          code: 'contato_com_telefone_invalido',
          message: `A caixa "${node.label}", item ${i + 1}: o telefone do contato não é válido — use o número com DDI (ex.: +5511999990000).`,
        });
      }
      // Figurinha só existe em .webp: outro formato o canal oficial recusa.
      if (item.type === 'sticker' && item.mime !== 'image/webp') {
        errors.push({
          node_id: node.id,
          code: 'figurinha_fora_do_formato',
          message: `A caixa "${node.label}", item ${i + 1}: o sticker precisa ser um arquivo .webp — troque o arquivo antes de publicar.`,
        });
      }
      // `storage_path` é ARQUIVO do Storage. Link e variável têm campo próprio
      // (`url`); um `https://…` ou `{{campo}}` DENTRO do path é fluxo antigo, de
      // antes desse campo existir — a cópia falharia e o item sumiria do envio.
      if (
        'storage_path' in item &&
        item.storage_path !== undefined &&
        (/^https?:/i.test(item.storage_path.trim()) || item.storage_path.includes('{{'))
      ) {
        errors.push({
          node_id: node.id,
          code: 'midia_sem_arquivo',
          message: `A caixa "${node.label}", item ${i + 1}: escolha o arquivo de novo — este item foi salvo num formato antigo e não seria enviado.`,
        });
      }
      // Link fixo que o servidor se recusaria a acessar (endereço interno, esquema
      // estranho, http em produção): o download falharia em TODA inscrição. Link
      // com variável só existe no envio — não dá para conferir aqui.
      if ('url' in item && item.url !== undefined && !item.url.includes('{{')) {
        let seguro = true;
        try {
          assertSafeOutboundUrl(item.url.trim());
        } catch {
          seguro = false;
        }
        if (!seguro) {
          errors.push({
            node_id: node.id,
            code: 'midia_com_link_invalido',
            message: `A caixa "${node.label}", item ${i + 1}: o link não é um endereço público válido (use https://…).`,
          });
        }
      }
      if (!emConstrucao.has(item.type)) continue;
      errors.push({
        node_id: node.id,
        code: 'item_de_conteudo_em_construcao',
        message: `A caixa "${node.label}", item ${i + 1}: o envio de ${TIPOS_DE_ITEM_DE_CONTEUDO[item.type].toLowerCase()} ainda não roda — remova este item ou troque o tipo antes de publicar.`,
      });
    }
    // Caixa só com Delay é VÁLIDA: é uma pausa curta entre duas caixas. O motor
    // espera o tempo somado e segue (ver o atalho no topo de `sendConteudoSequence`).
  }
}

/**
 * Os nós que ENVIAM algo (PIX, Voice Studio) ou REPORTAM algo (Pixel) precisam do mínimo para fazê-lo.
 * Sem isto o passo publica "configurado" e o motor passa por ele sem efeito nenhum.
 */
function validarNosDeEnvio(graph: FlowGraph, errors: PublishValidationError[], contexto: ContextoDoPublish = {}): void {
  for (const node of [...graph.nodes].sort(byId)) {
    const incompleto = (message: string) =>
      errors.push({ node_id: node.id, code: 'no_incompleto', message: `A caixa "${node.label}": ${message}` });
    if (node.type === 'pix_payment') {
      if (node.config.pix_key.trim() === '') incompleto('informe a chave PIX que a pessoa vai copiar.');
      if (node.config.card_image_url?.trim()) {
        incompleto('a imagem do cartão ainda não é enviada — apague o campo, o PIX sai como texto (mensagem, valor e chave).');
      }
    } else if (node.type === 'payment_gateway') {
      if (contexto.cobranca?.pronta === false) {
        incompleto('conecte e ligue a conta de cobrança (Asaas) em Configurações › Pagamentos antes de publicar.');
      }
      if (node.config.currency.trim().toUpperCase() !== 'BRL') incompleto('o provedor de cobrança só cobra em reais (BRL).');
      if (node.config.open_amount) {
        incompleto('valor aberto ainda não é suportado — informe o valor da cobrança.');
      } else if (valorEmCentavos(node.config.amount) === null) {
        incompleto('informe um valor maior que zero (ex.: 197,00) — variáveis não são aceitas no valor.');
      }
    } else if (node.type === 'whatsapp_template') {
      if (node.config.template_name.trim() === '') incompleto('escolha o modelo aprovado que será enviado.');
    } else if (node.type === 'voice_studio') {
      if (node.config.text.trim() === '') incompleto('escreva o texto que a voz vai falar.');
    } else if (node.type === 'meta_pixel') {
      if (eventoDoNo(node.config.event_type) === null) {
        incompleto(`o evento "${node.config.event_type}" não é um evento que a Meta reconhece — escolha um da lista.`);
      }
    }
  }
}

/**
 * O nó "Agente de IA": escolheu um agente, o agente existe NESTA organização e conduz uma conversa, e as três
 * saídas (cumpriu / passou do limite / silêncio) levam a algum lugar. A saída de escape (`else`) NÃO é cobrada: as
 * três saídas esgotam o que o motor produz, e exigir uma quarta ligação seria exigir um caminho que nunca corre.
 */
function validarAgentes(graph: FlowGraph, contexto: ContextoDoPublish, errors: PublishValidationError[]): void {
  for (const node of [...graph.nodes].sort(byId)) {
    if (node.type !== 'agent') continue;
    const id = node.config.agent_id;
    if (id === AGENT_NODE_UNSET_ID) {
      errors.push({
        node_id: node.id,
        code: 'agente_nao_escolhido',
        message: `A caixa "${node.label}" ainda não tem um agente: escolha quem conduz esta etapa.`,
      });
    } else if (contexto.agentes !== undefined) {
      const agente = contexto.agentes.get(id);
      const problema =
        agente === undefined
          ? 'O agente escolhido não existe mais neste workspace — escolha outro.'
          : agente.arquivado
            ? `O agente «${agente.nome}» foi arquivado — escolha outro.`
            : agente.tipo !== 'mcp_agent'
              ? `«${agente.nome}» é um agente antigo e não conduz conversa dentro de um fluxo — escolha um agente novo.`
              : !agente.publicado
                ? `O agente «${agente.nome}» ainda não tem versão publicada — publique-o antes de usá-lo aqui.`
                : null;
      if (problema !== null) {
        errors.push({ node_id: node.id, code: 'agente_indisponivel', message: `Caixa "${node.label}": ${problema}` });
      }
    }

  }
}

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateFlowForPublish(
  graph: FlowGraph,
  contexto: ContextoDoPublish = {}
): PublishValidationResult {
  const { nodes, edges } = graph;
  const errors: PublishValidationError[] = [];
  validarSuperficie(graph, contexto.surface ?? 'followup', errors);
  const etapas = contexto.etapas;
  const nomes: NomesDeValor = etapas ? { etapa: (id) => etapas.get(id)?.nome ?? null } : {};
  const nodesById = new Map(nodes.map((n) => [n.id, n]));
  const outEdges = buildOutEdges(edges);

  const triggers = nodes.filter((n) => n.type === 'trigger');
  if (triggers.length === 0) {
    errors.push({
      node_id: null,
      code: 'no_trigger',
      message: 'O fluxo não tem a caixa de início (gatilho). Arraste a caixa "Gatilho" para o canvas e ligue-a à primeira caixa.',
    });
  }
  if (triggers.length > 1) {
    for (const extra of triggers.slice(1)) {
      errors.push({
        node_id: extra.id,
        code: 'multiple_triggers',
        message: `A caixa "${extra.label}" é um segundo gatilho: o fluxo só pode ter um início. Apague esta caixa.`,
      });
    }
  }

  const startTrigger = triggers[0];
  // A caixa "Início" só promete o que roda. Origem WhatsApp tem motor (a mensagem
  // que chega no número vinculado) e a Cakto também (o aviso de pagamento); as
  // outras ainda não disparam nada, e publicar com elas seria um fluxo no ar
  // esperando um evento que nunca vem.
  if (startTrigger?.type === 'trigger') {
    const cfg = startTrigger.config;
    const origem = cfg.integration ?? 'whatsapp';
    if (origem === 'cakto') {
      if (eventoCaktoDoInicio(cfg) === null) {
        errors.push({
          node_id: startTrigger.id,
          code: 'inicio_com_origem_em_construcao',
          message: `A caixa "${startTrigger.label}" está com a origem Cakto, mas sem um evento que a Cakto manda. Edite a caixa e escolha o evento (Compra aprovada, Pix gerado…).`,
        });
      }
    } else if (origem !== 'whatsapp') {
      errors.push({
        node_id: startTrigger.id,
        code: 'inicio_com_origem_em_construcao',
        message: `A caixa "${startTrigger.label}" está com uma origem que ainda não dispara o fluxo. Edite a caixa e escolha "WhatsApp" ou "Cakto" — as outras origens (CRM, webhook, outras plataformas de pagamento) iniciam o fluxo pelo botão do gatilho, no topo.`,
      });
    } else if (eventoWhatsappDoInicio(cfg) === 'keyword' && normalizarParaGatilho(cfg.keyword ?? '') === '') {
      errors.push({
        node_id: startTrigger.id,
        code: 'inicio_sem_palavra_chave',
        message: `A caixa "${startTrigger.label}" está em "Palavra-chave recebida", mas a palavra-chave está em branco. Escreva a palavra, ou troque o evento para "Qualquer mensagem recebida".`,
      });
    }
  }
  if (startTrigger) {
    // CAIXA SOLTA NÃO É ERRO. Uma caixa que nada alcança simplesmente não roda — é o
    // mesmo princípio da saída solta logo abaixo: o funil só avança até onde foi
    // montado. Quem monta deixa caixas no canvas para ligar depois, e recusar a
    // publicação por isso prendia o dono num aviso que ele não sabia resolver.

    // SEM exigir caminho até um Fim: o lead pode parar no meio do funil (saída não ligada), e isso é decisão
    // do dono — antes `no_end_path` o obrigava a ligar cada ponta a um nó de Fim só para publicar.

    const { longWaitNodeIds, maxStepsExceeded } = analyzeCondensedPaths(
      startTrigger.id,
      nodes,
      nodesById,
      outEdges
    );
    for (const id of [...longWaitNodeIds].sort()) {
      errors.push({
        node_id: id,
        code: 'long_wait_needs_template',
        message: `A caixa "${nodesById.get(id)?.label ?? id}" escreve com IA depois de 24h ou mais de espera: escolha nela um "Modelo reserva", que é o que sai se a IA falhar.`,
      });
    }
    if (maxStepsExceeded) {
      errors.push({
        node_id: null,
        code: 'max_steps_exceeded',
        message: `O fluxo tem mais de ${MAX_PATH_STEPS} caixas em sequência no caminho mais longo. Divida-o em dois fluxos.`,
      });
    }
  }

  // Espera imune é para cadência LONGA. Uma imune de dez minutos prende um lead
  // no meio da conversa: ele responde, e nada no motor encurta a espera — que é
  // exatamente o que a imunidade promete, e exatamente o que ninguém quer num
  // intervalo curto. O piso é o mesmo 24h que já separa espera curta de longa.
  for (const node of [...nodes].sort(byId)) {
    if (node.type !== 'wait') continue;
    const cfg = node.config;
    if (cfg.mode !== 'fixed' || cfg.immune_to_reply !== true) continue;
    if (cfg.duration_ms < LONG_WAIT_THRESHOLD_MS) {
      errors.push({
        node_id: node.id,
        code: 'immune_wait_too_short',
        message: `A caixa "${node.label}" está marcada para não ser interrompida pela resposta do contato, e isso só vale para esperas de 24h ou mais. Aumente a espera ou desmarque a opção.`,
      });
    }
  }

  // SAÍDA NÃO LIGADA NÃO É ERRO. O funil só avança até onde foi montado: o lead que sai por uma saída sem
  // aresta FICA no nó (`park`, node-handlers.ts), e a linha do tempo diz qual saída faltou. Antes o publish
  // recusava (missing_branch_edge & cia) e o motor, nos legados, escapava para «Outros casos» — que manda o
  // lead por um caminho que a decisão não tomou.

  // …mas DUAS linhas na mesma saída é: o motor segue uma só, e a outra seria um caminho
  // desenhado que nunca roda. O canvas já troca a antiga pela nova; isto pega o fluxo
  // antigo ou importado. (Várias linhas ENTRANDO na mesma caixa são caminhos que se
  // juntam — não há conflito.)
  for (const conflito of saidasComMaisDeUmaLinha(graph)) {
    const origem = nodesById.get(conflito.node_id);
    if (!origem) continue;
    const ramos = nodeBranches(origem);
    const ramo = ramos.find((b) => b.id === conflito.saida);
    const qual = ramos.length > 1 && ramo ? ` pela saída "${rotuloDoRamo(ramo, nomes)}"` : '';
    errors.push({
      node_id: origem.id,
      code: 'saida_com_mais_de_uma_linha',
      message: `A caixa "${origem.label}" tem ${conflito.edge_ids.length} linhas saindo${qual}, e o fluxo só segue uma. Apague as que sobram e deixe uma linha só.`,
    });
  }

  for (const node of [...nodes].sort(byId)) {
    if (node.type === 'condition') conferirRegras(node, contexto, errors);
  }

  validarAgentes(graph, contexto, errors);
  validarItensDeConteudo(graph, errors);
  validarNosDeEnvio(graph, errors, contexto);

  // A carência mínima de quem espera resposta. (A cobertura das saídas saiu: ver o aviso acima.)
  for (const node of [...nodes].sort(byId)) {
    if (node.type !== 'ai_classify' && node.type !== 'match_reply' && node.type !== 'menu') continue;
    if (node.config.grace_timeout_ms < 900_000) {
      errors.push({
        node_id: node.id,
        code: 'grace_too_short',
        message: `A caixa "${node.label}" espera a resposta por menos de 15 minutos. Aumente o tempo de espera para 15 minutos ou mais.`,
      });
    }
  }

  // cycle_without_wait — exact, not an approximation: a directed cycle with no
  // sufficient-wait node exists IFF removing every sufficient-wait node still
  // leaves a cycle (SCC with >1 node, or a self-loop) in the remaining
  // subgraph. Runs independently of trigger reachability: a loop among boxes
  // the trigger does not reach yet is still a loop the moment they get connected.
  const sufficientWaitIds = new Set(nodes.filter(isSufficientWaitNode).map((n) => n.id));
  const remainingIds = nodes.map((n) => n.id).filter((id) => !sufficientWaitIds.has(id));
  const remainingEdges = edges.filter(
    (e) => !sufficientWaitIds.has(e.source) && !sufficientWaitIds.has(e.target)
  );
  const remainingOutEdges = buildOutEdges(remainingEdges);
  const cycleComponents = stronglyConnectedComponents(remainingIds, remainingOutEdges);
  for (const component of cycleComponents) {
    if (!isCycleComponent(component, remainingOutEdges)) continue;
    const nodeId = [...component].sort()[0]!;
    errors.push({
      node_id: nodeId,
      code: 'cycle_without_wait',
      message: `A caixa "${nodesById.get(nodeId)?.label ?? nodeId}" faz parte de um laço sem pausa: o fluxo voltaria a ela sem parar. Coloque no laço um "Delay" de 5 minutos ou mais, ou uma caixa que espere resposta.`,
    });
  }

  if (errors.length === 0) return { ok: true };

  errors.sort((a, b) => {
    const rankDiff = PUBLISH_ERROR_CODES.indexOf(a.code) - PUBLISH_ERROR_CODES.indexOf(b.code);
    if (rankDiff !== 0) return rankDiff;
    return (a.node_id ?? '').localeCompare(b.node_id ?? '');
  });

  return { ok: false, errors };
}
