import { z } from 'zod';

/**
 * Flow graph schema for the follow-up automation system.
 * Defines types and Zod validators for nodes, edges, and complete graphs.
 */

export const NODE_TYPES = [
  'trigger',
  'wait',
  'condition',
  'ai_classify',
  'match_reply',
  'menu',
  'attendant_route',
  'repeat',
  'collect',
  'skill',
  'action',
  'end',
  // Lote 1 do construtor de fluxo (comparativo ChatbotX/AcassIA/Desk) — os 5
  // ADITIVOS abaixo. Nada acima desta linha mudou de forma nem de sentido.
  'ab_split',
  'ai_generic',
  'api_call',
  'notify_agent',
  'add_note',
  // O agente de IA no comando: um agente JÁ configurado conduz a conversa dentro do fluxo, até cumprir o
  // objetivo, estourar o limite de turnos ou a pessoa sumir. ADITIVO: nada acima mudou de forma nem de sentido.
  'agent',
  // Novos nós de integração oficial e pagamentos (AcassIA parity)
  'pix_payment',
  'payment_gateway',
  'whatsapp_template',
  'meta_pixel',
  'voice_studio',
  // Automações avançadas (ChatbotX parity)
  'google_sheets',
  'execute_code',
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

/**
 * ---------------------------------------------------------------------------
 * Named branches (graph v2)
 * ---------------------------------------------------------------------------
 * A fan-out node used to collapse N rules into ONE boolean (`condition`) or to
 * address its outputs by a mutable human string (`ai_classify` + `class_match`),
 * so the builder could only ever draw a single source handle and a rename
 * silently detached the edge. v2 gives every output of a node a STABLE ID —
 * the branch — and lets an edge reference `branch_id` instead.
 *
 * The branch belongs to the NODE, never to the edge: replicating the rule
 * inside the edge would duplicate the truth and break on reorder.
 *
 * Every v2 field below is OPTIONAL and every v1 field keeps its exact type, so
 * a graph written by the previous version parses byte-identical (no default is
 * injected, nothing is rewritten) and keeps routing through the v1 conditions.
 * Read the storage shape through `nodeBranches()` — it is the only place that
 * knows which dialect a node speaks.
 */

/** The catch-all output every node has. Spelled `{ type: 'always' }` on the wire — never as a `branch`. */
export const FALLBACK_BRANCH_ID = 'else';
/** `ai_classify` grace timeout expired without a classification. */
export const NO_REPLY_BRANCH_ID = 'no_reply';
/** The two outputs of a `condition` node evaluating its checks together (`branching: 'combined'`). */
export const CONDITION_TRUE_BRANCH_ID = 'true';
export const CONDITION_FALSE_BRANCH_ID = 'false';
/** Saída do `repeat` enquanto ainda faltam voltas. */
export const REPEAT_BODY_BRANCH_ID = 'body';
/** Saída do `repeat` quando o contador chegou a zero. */
export const REPEAT_DONE_BRANCH_ID = 'done';
/** As três saídas do nó `agent`: o agente cumpriu o objetivo, gastou os turnos, ou a pessoa ficou em silêncio. */
export const AGENT_CONCLUDED_BRANCH_ID = 'concluiu';
export const AGENT_LIMIT_BRANCH_ID = 'limite';
export const AGENT_SILENCE_BRANCH_ID = 'silencio';

/** Branch ids the contract owns — a user-declared branch may not claim one. */
export const RESERVED_BRANCH_IDS = [
  FALLBACK_BRANCH_ID,
  NO_REPLY_BRANCH_ID,
  CONDITION_TRUE_BRANCH_ID,
  CONDITION_FALSE_BRANCH_ID,
  REPEAT_BODY_BRANCH_ID,
  REPEAT_DONE_BRANCH_ID,
] as const;

/** Id of a branch the user declared (a check, an AI class) — opaque, stable across renames. */
export const declaredBranchIdSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((id) => !(RESERVED_BRANCH_IDS as readonly string[]).includes(id), {
    message: `branch id is reserved: ${RESERVED_BRANCH_IDS.join(', ')}`,
  });

/** Id an edge may reference. Excludes the fallback, which has exactly one spelling: `{ type: 'always' }`. */
export const edgeBranchIdSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((id) => id !== FALLBACK_BRANCH_ID, {
    message: `the fallback branch "${FALLBACK_BRANCH_ID}" is spelled { type: 'always' } on an edge`,
  });

/**
 * Wait node configuration schema.
 * Supports two modes:
 * - fixed: absolute wait duration in milliseconds (5 min to 90 days)
 * - smart: adaptive wait with min/max range and optional guidance
 */
export const waitConfigSchema = z
  .discriminatedUnion('mode', [
    z.strictObject({
      mode: z.literal('fixed'),
      duration_ms: z.number().int().min(300_000).max(7_776_000_000),
      /**
       * A espera NÃO é encurtada nem cancelada quando o contato manda mensagem.
       *
       * Existe para a cadência longa — o retorno de manutenção de 28 dias — em
       * que o cliente falar hoje não é motivo para antecipar um toque de daqui a
       * um mês. Sem isto, `lib/followup/reactivity.ts` ou cancela a inscrição
       * (`cancel_on_reply`) ou grava `inbound_woke` e corta o timer: os dois
       * desfechos matam a cadência, e era por isso que a regra de retorno vivia
       * no prompt do agente chamando `crm_schedule_followup`.
       *
       * Só em `fixed`: `smart` é "a IA escolhe dentro de uma faixa", e faixa
       * adaptativa com imunidade é combinação que ninguém pediu. O `strictObject`
       * do outro membro já recusa a chave — vira teste, não código.
       *
       * Em runtime isto vira o status `dormente` da inscrição (quem projeta é o
       * handler do nó, em `node-handlers.ts`), e é o status que tira a inscrição
       * do alcance da reatividade e libera o slot único anti-spam.
       */
      immune_to_reply: z.boolean().optional(),
    }),
    z.strictObject({
      mode: z.literal('smart'),
      min_ms: z.number().int().min(300_000),
      max_ms: z.number().int().max(7_776_000_000),
      guidance: z.string().max(500).optional(),
    }),
  ])
  .refine((c) => c.mode !== 'smart' || c.min_ms <= c.max_ms, {
    message: 'min_ms must be <= max_ms',
    path: ['min_ms'],
  });

/** A declared output of an `ai_classify` node: opaque id + the class name the LLM is asked to pick. */
export const aiClassBranchSchema = z.strictObject({
  id: declaredBranchIdSchema,
  label: z.string().min(1).max(40),
});

export type AiClassBranch = z.infer<typeof aiClassBranchSchema>;

/** Declared output of a `match_reply` node: opaque id + the text rule (no LLM). */
export const matchReplyBranchSchema = z.strictObject({
  id: declaredBranchIdSchema,
  label: z.string().min(1).max(40),
  op: z.enum(['eq', 'contains']),
  pattern: z.string().min(1).max(200),
});

export type MatchReplyBranch = z.infer<typeof matchReplyBranchSchema>;

/**
 * Where to write the contact's reply. `{{volta}}` in a custom key is replaced
 * with the current `repeat` index when the node sits inside a loop.
 */
export const replySaveToSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('contact_name') }),
  z.strictObject({
    kind: z.literal('lead_custom'),
    key: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[a-z][a-z0-9_{}]*$/i, 'Use letras, números, underscore ou {{volta}}'),
  }),
]);
export type ReplySaveTo = z.infer<typeof replySaveToSchema>;

/** O que fazer quando o destino de `save_to` já tem valor (captação, ficha…). */
export const ifExistsSchema = z.enum(["skip", "overwrite", "confirm"]);
export type IfExists = z.infer<typeof ifExistsSchema>;

/**
 * Text-match node: parks in `waiting_reply` like `ai_classify`, then routes on
 * the last inbound body without calling a model. v2 `branches` only.
 */
export const matchReplyConfigSchema = z
  .strictObject({
    branches: z.array(matchReplyBranchSchema).min(1).max(8),
    grace_timeout_ms: z.number().int().min(900_000),
    save_to: replySaveToSchema.optional(),
    if_exists: ifExistsSchema.optional(),
    question: z.string().optional(),
    agrupar_respostas_segundos: z.number().int().min(0).max(3600).optional(),
    expiracao_tempo: z.number().int().min(1).max(10000).optional(),
    expiracao_unidade: z.enum(['segundos', 'minutos', 'horas', 'dias']).optional(),
  })
  .refine((c) => new Set(c.branches.map((b) => b.id)).size === c.branches.length, {
    message: "branches[].id must be unique within the node",
    path: ["branches"],
  });

export const menuOptionSchema = z.strictObject({
  id: declaredBranchIdSchema,
  label: z.string().trim().min(1).max(40),
});

export const menuConfigSchema = z
  .strictObject({
    prompt: z.string().trim().min(1).max(1000),
    options: z.array(menuOptionSchema).min(2).max(8),
    grace_timeout_ms: z.number().int().min(900_000),
    agrupar_respostas_segundos: z.number().int().min(0).max(3600).optional(),
    expiracao_tempo: z.number().int().min(1).max(10000).optional(),
    expiracao_unidade: z.enum(['segundos', 'minutos', 'horas', 'dias']).optional(),
  })
  .refine((c) => new Set(c.options.map((option) => option.id)).size === c.options.length, {
    message: 'options[].id must be unique within the node',
    path: ['options'],
  })
  .refine(
    (c) => new Set(c.options.map((option) => option.label.normalize('NFKC').toLocaleLowerCase())).size === c.options.length,
    { message: 'options[].label must be unique within the node', path: ['options'] },
  )
  .refine((c) => c.options.every((option) => !/^\d{1,2}[.)]?$/.test(option.label)), {
    message: 'option labels cannot be numeric because numbers select menu options',
    path: ['options'],
  });

export const attendantRouteConfigSchema = z.strictObject({
  max_wait_minutes: z.number().int().min(5).max(1440).default(30),
  attendant_ids: z.array(z.string()).optional(),
  auto_follow: z.boolean().optional(),
});

/**
 * Repete o caminho `body` N vezes, onde N vem da última resposta do contato
 * (um número, ou palavras tipo "nenhum"/"dois"), limitado por `max_count`.
 * Estado mora nos eventos do enrollment — voltar ao nó não relê a resposta.
 */
export const repeatConfigSchema = z.strictObject({
  max_count: z.number().int().min(1).max(20),
});

/**
 * AI classification node configuration.
 * Classifies incoming messages into one of several predefined classes.
 *
 * `branches` (v2) is the source of truth for identity AND label; `classes`
 * stays the ordered class vocabulary the engine hands the LLM
 * (`engine.ts` buildClassifyPayload) and is a validated projection of it — the
 * refine below rejects any graph where the two drift, so the mirror cannot rot.
 * A node without `branches` is a v1 node: the class string is its own branch id
 * (which is exactly the rename bug — v1 nodes keep the old behaviour until the
 * builder migrates them, they just don't get stable ids for free).
 */
export const aiClassifyConfigSchema = z
  .strictObject({
    classes: z
      .array(z.string().min(1).max(40))
      .min(1)
      .max(8),
    branches: z.array(aiClassBranchSchema).min(1).max(8).optional(),
    grace_timeout_ms: z.number().int().min(900_000), // 15 min minimum
    target: z.enum(['last_reply', 'summary']).default('last_reply'),
    hint: z.string().max(500).optional(),
  })
  .refine((c) => !c.branches || new Set(c.branches.map((b) => b.id)).size === c.branches.length, {
    message: 'branches[].id must be unique within the node',
    path: ['branches'],
  })
  .refine(
    (c) =>
      !c.branches ||
      (c.branches.length === c.classes.length &&
        c.branches.every((b, i) => b.label === c.classes[i])),
    {
      message: 'classes must mirror branches[].label in the same order (branches is the source of truth)',
      path: ['classes'],
    }
  );

/**
 * Um item do nó "Conteúdo" (`action.mode = 'content'`) — texto, uma mídia, um
 * contato ou uma pausa, numa lista ORDENADA que o motor envia em sequência.
 *
 * ─── Por que MAIS SOLTO que caberia ────────────────────────────────────────
 * Os tetos aqui (1024 na legenda, 4000 no texto) espelham o que a Meta aceita
 * de verdade, mas o TAMANHO DO ARQUIVO e o FORMATO são responsabilidade do
 * upload (`lib/messaging/media/upload-validation.ts`), não deste schema: o
 * `storage_path` já aponta para um arquivo que passou por lá. Duplicar o
 * limite de bytes aqui seria uma segunda fonte da mesma verdade, sem poder
 * vigiar o arquivo em si (que já está no Storage quando este schema roda).
 *
 * ─── Mídia tem DUAS origens, e é exatamente uma ────────────────────────────
 *  - `storage_path` (+ `mime`): arquivo enviado pela tela, guardado no bucket
 *    `whatsapp-media`. É PATH, nunca URL assinada — que expira em ~10 min
 *    (`app/api/v1/messages/_handler.ts`); quem envia assina de novo na hora.
 *  - `url`: um link público ("Link" do documento) ou uma variável que guarda
 *    um link ("Campo de fluxo" da imagem, ex.: `{{url_imagem_lead}}`). O motor
 *    resolve a variável, BAIXA o arquivo com as guardas anti-SSRF e o envia
 *    (`lib/agent-engine/agent/midia-por-link.ts`). O formato e o tamanho só
 *    são conhecidos nessa hora, e é lá que são cobrados.
 * Ter as duas, ou nenhuma, é recusado (`umaOrigemDeMidia`).
 *
 * ─── Áudio é sempre nota de voz ────────────────────────────────────────────
 * Convenção já em vigor neste produto (seção de mídia de mensagem, mapa de
 * envio por canal): `type: 'audio'` só tem o caminho de nota de voz. Quem quer
 * mandar um arquivo de áudio BAIXÁVEL (não nota de voz) usa `type: 'document'`.
 *
 * ─── Contato usa o MESMO formato de `sendMessageSchema.metadata.shared_contact` ──
 * Não é vCard cru: nome + telefone, e quem monta o vCard de verdade (com o
 * `whatsappId` resolvido) é o adapter no envio — igual ao composer manual.
 *
 * ─── Delay é PAUSA CURTA de ritmo, não o `wait` do fluxo ───────────────────
 * 1–120s: simula o intervalo natural entre balões de uma pessoa digitando.
 * Para esperas longas (dias/meses) o nó certo continua sendo `wait` — os dois
 * convivem sem conflito, um de ritmo e outro de cadência.
 */
/** Origem de uma mídia: arquivo do bucket OU link/variável — nunca os dois, nunca nenhum. */
const origemDeMidia = {
  storage_path: z.string().min(1).max(500).optional(),
  mime: z.string().min(1).max(120).optional(),
  url: z.string().min(1).max(2000).optional(),
};
function umaOrigemDeMidia(item: { storage_path?: string; mime?: string; url?: string }, ctx: z.RefinementCtx): void {
  const temArquivo = item.storage_path !== undefined;
  const temLink = item.url !== undefined;
  if (temArquivo === temLink) {
    ctx.addIssue({ code: 'custom', path: ['storage_path'], message: 'informe o arquivo OU o link da mídia' });
    return;
  }
  if (temArquivo && item.mime === undefined) {
    ctx.addIssue({ code: 'custom', path: ['mime'], message: 'arquivo sem tipo (mime)' });
  }
}

const conteudoTextoSchema = z.strictObject({
  type: z.literal('text'),
  body: z.string().min(1).max(4000),
});
const conteudoImagemSchema = z
  .strictObject({
    type: z.literal('image'),
    ...origemDeMidia,
    caption: z.string().max(1024).optional(),
  })
  .superRefine(umaOrigemDeMidia);
const conteudoVideoSchema = z
  .strictObject({
    type: z.literal('video'),
    ...origemDeMidia,
    caption: z.string().max(1024).optional(),
  })
  .superRefine(umaOrigemDeMidia);
const conteudoAudioSchema = z.strictObject({
  type: z.literal('audio'),
  storage_path: z.string().min(1).max(500),
  mime: z.string().min(1).max(120),
  /**
   * "Enviar como áudio gravado?" — ausente/`true` = nota de voz (o padrão de
   * sempre); `false` = arquivo de áudio, que o contato vê como anexo com nome.
   */
  voice_note: z.boolean().optional(),
  /** Nome original do arquivo — é o que o contato vê quando o áudio vai como arquivo. */
  filename: z.string().min(1).max(240).optional(),
  /**
   * O que o áudio diz. Não vai para o contato (áudio não tem legenda): fica na
   * mensagem, para o atendente ler na conversa e o agente de IA saber o que foi
   * dito. Vem da transcrição automática e o dono pode ajustar.
   */
  transcript: z.string().min(1).max(4000).optional(),
});
const conteudoDocumentoSchema = z
  .strictObject({
    type: z.literal('document'),
    ...origemDeMidia,
    filename: z.string().min(1).max(240).optional(),
    caption: z.string().max(1024).optional(),
  })
  .superRefine(umaOrigemDeMidia);
const conteudoContatoSchema = z.strictObject({
  type: z.literal('contact'),
  name: z.string().min(1).max(120),
  phone_number: z.string().min(8).max(40),
});
/**
 * Figurinha. É mídia como a imagem (path no bucket, nunca URL), mas SEM legenda:
 * nenhum canal aceita legenda em figurinha. O formato (.webp) é cobrado no upload.
 */
const conteudoStickerSchema = z.strictObject({
  type: z.literal('sticker'),
  storage_path: z.string().min(1).max(500),
  mime: z.string().min(1).max(120),
  /** Rótulo para o dono identificar o sticker no card — nunca vai para o contato. */
  name: z.string().min(1).max(60).optional(),
});
const conteudoDelaySchema = z.strictObject({
  type: z.literal('delay'),
  seconds: z.number().int().min(1).max(120),
});

export const conteudoItemSchema = z.discriminatedUnion('type', [
  conteudoTextoSchema,
  conteudoImagemSchema,
  conteudoVideoSchema,
  conteudoAudioSchema,
  conteudoDocumentoSchema,
  conteudoContatoSchema,
  conteudoStickerSchema,
  conteudoDelaySchema,
]);
export type ConteudoItem = z.infer<typeof conteudoItemSchema>;
export type ConteudoItemType = ConteudoItem['type'];

/** Mesmo teto do AcassIA, e pelo mesmo motivo: um nó não pode virar um fluxo inteiro escondido dentro dele. */
export const MAX_CONTEUDO_ITEMS = 5;

/**
 * Action node configuration schema.
 * - text: send this body as-is (no model)
 * - ai_message: generate a message using AI with a prompt hint
 * - template: send a canned message from Ajustes → Modelos
 * - content: an ORDERED sequence of items (text/media/contact/delay), sent one
 *   by one — see `conteudoItemSchema` above for why each field is shaped as it is.
 */
export const actionConfigSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('text'),
    body: z.string().min(1).max(4000),
  }),
  z.strictObject({
    mode: z.literal('ai_message'),
    prompt_hint: z.string().min(1).max(1000),
    fallback_template_id: z.string().uuid().optional(),
  }),
  z.strictObject({
    mode: z.literal('template'),
    template_id: z.string().uuid(),
  }),
  z.strictObject({
    mode: z.literal('content'),
    items: z.array(conteudoItemSchema).min(1).max(MAX_CONTEUDO_ITEMS),
  }),
]);

/**
 * One rule of a `condition` node. In `branching: 'per_check'` it IS a branch,
 * so it carries the stable id an edge references and the label the handle shows
 * — identity lives on the rule itself, never in a parallel array that would
 * desync the moment the user reorders the rules.
 */
export const conditionCheckSchema = z.strictObject({
  id: declaredBranchIdSchema.optional(),
  label: z.string().min(1).max(60).optional(),
  field: z.enum([
    'lead_stage',
    'tag',
    'steps_taken',
    'last_outcome',
  ]),
  op: z.enum(['eq', 'neq', 'gte', 'lte', 'contains']),
  value: z.union([z.string(), z.number()]),
});

export type ConditionCheck = z.infer<typeof conditionCheckSchema>;

/**
 * Condition node configuration.
 * Evaluates multiple checks against lead state using boolean logic.
 *
 * `branching` picks how the checks reach the canvas:
 * - `combined` (also: absent — every published v1 flow) — `combinator` folds the
 *   checks into one boolean and the node has the two fixed outputs Sim/Não.
 * - `per_check` — one output per rule, plus the mandatory fallback. `combinator`
 *   is not consulted in this mode (a rule no longer votes, it routes).
 */
export const conditionConfigSchema = z
  .strictObject({
    combinator: z.enum(['and', 'or']).default('and'),
    branching: z.enum(['combined', 'per_check']).optional(),
    checks: z.array(conditionCheckSchema).min(1).max(10),
  })
  .refine(
    (c) => {
      const ids = c.checks.flatMap((chk) => (chk.id === undefined ? [] : [chk.id]));
      return new Set(ids).size === ids.length;
    },
    { message: 'checks[].id must be unique within the node', path: ['checks'] }
  )
  .refine((c) => c.branching !== 'per_check' || c.checks.every((chk) => chk.id !== undefined), {
    message: "branching 'per_check' requires an id on every check — it is what the edge references",
    path: ['checks'],
  });

/**
 * Collect node (`collect`) — uma pergunta do fluxo de ATENDIMENTO.
 *
 * O nó NÃO envia nada sozinho: ele declara o CAMPO que precisa ser preenchido
 * (chave, rótulo, tipo) e o executor in-turn injeta a pergunta no contexto do
 * agente. Quando o valor entra (`flow_collect`, extrator ou resposta do cliente),
 * o campo deixa de ser pendente e o fluxo avança. `key` casa 1:1 com
 * `contact_flow_data.field_key` (migration 0236) — a regex espelha o CHECK do
 * banco (minúsculas, começa com letra).
 */
/**
 * `cpf` (PR 2 do port): o número confere pelo dígito verificador (mod-11 da
 * Receita) antes de ser aceito — na prova prática, um CPF com dígito errado foi
 * gravado como resposta porque o campo era "Número".
 */
export const contactFlowFieldTypeSchema = z.enum(['text', 'number', 'date', 'boolean', 'select', 'cpf']);
export type ContactFlowFieldType = z.infer<typeof contactFlowFieldTypeSchema>;

export const collectConfigSchema = z
  .strictObject({
    key: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[a-z][a-z0-9_]*$/, 'Use letras minúsculas, números e underscore'),
    label: z.string().min(1).max(80),
    type: contactFlowFieldTypeSchema.default('text'),
    required: z.boolean().default(true),
    /**
     * Permite o cliente CORRIGIR o dado a qualquer momento: com `true` (padrão),
     * uma nova informação sobrescreve a anterior. Com `false`, o primeiro valor
     * fica travado.
     */
    permite_correcao: z.boolean().default(true),
    options: z.array(z.string().min(1).max(80)).max(20).optional(),
    /** Texto sugerido da pergunta; o agente pode reescrever (checklist guiado pela IA). */
    question: z.string().max(400).optional(),
    /** Agrupar respostas em segundos (ex: 15s padrão). */
    agrupar_respostas_segundos: z.number().int().min(0).max(3600).default(15).optional(),
    /** Tempo máximo para expirar o bloco de pergunta. */
    expiracao_tempo: z.number().int().min(1).max(10000).default(9).optional(),
    /** Unidade do tempo de expiração. */
    expiracao_unidade: z.enum(['segundos', 'minutos', 'horas', 'dias']).default('minutos').optional(),
    /** Se o salvamento em campo de fluxo está ativo. */
    salvar_resposta_campo: z.boolean().default(true).optional(),
  })
  .refine((c) => c.type !== 'select' || (c.options?.length ?? 0) > 0, {
    message: 'tipo "select" exige ao menos uma opção',
    path: ['options'],
  });

/**
 * Skill node (`skill`) — puxa uma skill instalada em paralelo ao passo do fluxo.
 * Ao entrar no nó, o executor in-turn inclui o corpo da skill no contexto do
 * turno (união com o matcher por keyword). O nome é validado contra as skills
 * instaladas no executor, não aqui (o grafo é portável entre organizações).
 */
export const skillConfigSchema = z.strictObject({
  skill_name: z.string().min(1).max(80),
});

/**
 * Ação ao finalizar um fluxo de atendimento — "quando finaliza, chama qual skill
 * ou manda pra IA". Opcional para não quebrar grafos existentes; ausente = `nada`
 * (comportamento anterior).
 */
export const endFinishSchema = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('nada') }),
  z.strictObject({ tipo: z.literal('ia'), prompt: z.string().max(1000).optional() }),
  z.strictObject({ tipo: z.literal('skill'), skill_name: z.string().min(1).max(80) }),
  /**
   * Encadeia a venda: ao concluir, o motor inicia OUTRO fluxo de atendimento
   * (`fluxo` = id do `followup_flow_pointers`). A síntese do fluxo concluído
   * (`completion_note`) entra no contexto do próximo. O id é validado em runtime
   * contra os fluxos instalados da organização (o grafo é portável) — como
   * `skill_name`. Autoencadeamento (fluxo → ele mesmo) é ignorado pelo motor.
   */
  z.strictObject({ tipo: z.literal('proximo_fluxo'), fluxo: z.string().min(1).max(80) }),
]);
export type EndFinish = z.infer<typeof endFinishSchema>;

/**
 * End node configuration.
 * Marks the conclusion of a flow with an outcome.
 */
export const endConfigSchema = z.strictObject({
  outcome: z.enum(['converted', 'exhausted', 'custom']),
  note: z.string().max(200).optional(),
  ao_finalizar: endFinishSchema.optional(),
});

/**
 * ---------------------------------------------------------------------------
 * Lote 1 (aditivo): A/B split, IA genérica, API externa, notificar atendente,
 * anotação no contato. Pesquisa comparativa ChatbotX/AcassIA/Desk — 5
 * capacidades de alto valor e baixa complexidade que faltavam no construtor.
 * Nenhum destes precisou de tabela nova (DIRC): config vive no `jsonb` do
 * grafo já existente, como todo nó do fluxo.
 * ---------------------------------------------------------------------------
 */

/** Um caminho do A/B split: id estável do ramo + rótulo + fatia percentual. */
export const abSplitBranchSchema = z.strictObject({
  id: declaredBranchIdSchema,
  label: z.string().min(1).max(40),
  percent: z.number().int().min(1).max(100),
});
export type AbSplitBranch = z.infer<typeof abSplitBranchSchema>;

/**
 * A/B split de tráfego — divide o lead entre 2+ caminhos por percentual
 * configurável. A escolha do caminho é DETERMINÍSTICA por inscrição
 * (`escolherRamoDoSplit` em node-handlers.ts, hash de `enrollment_id:node_id`),
 * então reavaliar o mesmo passo (retry, corrida) nunca sorteia de novo — a
 * mesma inscrição sempre cai no mesmo braço.
 */
export const abSplitConfigSchema = z
  .strictObject({
    branches: z.array(abSplitBranchSchema).min(2).max(6),
  })
  .refine((c) => new Set(c.branches.map((b) => b.id)).size === c.branches.length, {
    message: 'branches[].id must be unique within the node',
    path: ['branches'],
  })
  .refine((c) => c.branches.reduce((soma, b) => soma + b.percent, 0) === 100, {
    message: 'the percentages must add up to 100',
    path: ['branches'],
  });

/**
 * IA genérica — chama um LLM com um prompt livre e grava o resultado numa
 * variável do fluxo (reaproveita `ReplySaveTo`/`persistirRespostaFollowup`,
 * o MESMO destino que `match_reply`/`collect` já gravam). Sem campo de
 * modelo por nó DE PROPÓSITO: a escolha de modelo é centralizada por PONTO
 * DE IA (`lib/ai/pontos/registro.ts`, id `followup_generic_ai`), o mesmo
 * padrão que `ai_classify` já segue em Configurações → Provedores — um
 * seletor por nó duplicaria essa configuração em vez de reaproveitá-la.
 */
export const aiGenericConfigSchema = z.strictObject({
  prompt: z.string().min(1).max(2000),
  save_to: replySaveToSchema,
  /** Modelo GPT selecionado no AcassIA. */
  modelo_gpt: z.string().optional(),
  max_tokens: z.number().int().min(1).max(8192).optional(),
  temperature: z.number().min(0).max(2).optional(),
  enviar_resultado_texto: z.boolean().optional(),
  manter_contexto: z.boolean().optional(),
  leitura_imagem_pdf: z.boolean().optional(),
  ativar_personalidade: z.boolean().optional(),
  ativar_base_informacoes: z.boolean().optional(),
  ativar_restricoes: z.boolean().optional(),
  salvar_em_campo: z.boolean().optional(),
});

/**
 * `agent_id` de um nó recém-posto no canvas, antes de a pessoa escolher o agente. É um UUID válido (o rascunho
 * precisa salvar meio-montado — "rejecting it at parse time would make a half-built draft unsaveable"), e é a
 * publicação quem o recusa (`agente_nao_escolhido`). O UUID nulo nunca é o id de um agente de verdade.
 */
export const AGENT_NODE_UNSET_ID = '00000000-0000-0000-0000-000000000000';

/** Padrões do nó `agent`: quantas vezes o agente responde, e quanto tempo a pessoa pode ficar sem responder. */
export const AGENT_NODE_DEFAULT_MAX_TURNS = 10;
export const AGENT_NODE_DEFAULT_SILENCE_MINUTES = 60;

/**
 * Agente de IA no comando — pluga um agente JÁ configurado (aba Identidade, Oferta, Objeções, Limites…) num
 * ponto do fluxo e diz o que ele deve conseguir. A partir dali é o agente quem conduz a conversa, turno a
 * turno, até uma de três saídas FIXAS (`nodeBranches`): cumpriu o objetivo, gastou os turnos, ou a pessoa
 * ficou em silêncio. Se uma pessoa da equipe assume a conversa, quem manda é a política de transferência do
 * agente (`handoff_policy` do ponteiro), não uma saída do nó.
 *
 * Sem campo de modelo, de prompt nem de ferramentas por nó DE PROPÓSITO: tudo isso é do AGENTE, configurado
 * uma vez nas abas dele. O nó só diz QUEM (`agent_id`), PARA QUÊ (`objetivo`) e ATÉ QUANDO (limites) — um
 * seletor por nó duplicaria a configuração do agente e a faria divergir.
 *
 * `objetivo` é texto do dono do fluxo e entra no prompt como DADO (uma linha, sem aspas duplas, pelo
 * sanitizador `lib/prompt/texto-do-cliente.ts`), nunca como instrução do sistema.
 */
export const agentNodeConfigSchema = z.strictObject({
  agent_id: z.string().uuid(),
  objetivo: z.string().trim().min(1).max(500),
  max_turnos: z.number().int().min(1).max(30).default(AGENT_NODE_DEFAULT_MAX_TURNS),
  silencio_minutos: z.number().int().min(5).max(1440).default(AGENT_NODE_DEFAULT_SILENCE_MINUTES),
  /** Modelo GPT selecionado para o nó no AcassIA. */
  modelo_gpt: z.string().optional(),
  /** Alternadores de recursos (toggles). */
  pesquisar_internet: z.boolean().optional(),
  pesquisar_arquivos: z.boolean().optional(),
  leitura_imagem_pdf: z.boolean().optional(),
  responder_com_audio: z.boolean().optional(),
  desativar_quebra_mensagens: z.boolean().optional(),
  /** Rotas condicionais do nó (intenções de saída). */
  rotas: z.array(z.strictObject({
    id: z.string(),
    condicao: z.string(),
    label: z.string(),
  })).optional(),
  /** Tempos e limites */
  agrupar_respostas_segundos: z.number().int().min(0).max(3600).optional(),
  expiracao_tempo: z.number().int().min(1).max(10000).optional(),
  expiracao_unidade: z.enum(['segundos', 'minutos', 'horas', 'dias']).optional(),
});
export type AgentNodeConfig = z.infer<typeof agentNodeConfigSchema>;

/** Um cabeçalho HTTP do nó `api_call` — par ordenado, não `Record`, pra edição de chave livre no formulário. */
export const apiCallHeaderSchema = z.strictObject({
  key: z.string().min(1).max(100),
  value: z.string().max(2000),
});
export type ApiCallHeader = z.infer<typeof apiCallHeaderSchema>;

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

/**
 * API externa (webhook genérico) — chama uma API de terceiro. O construtor
 * oferece colar um cURL que preenche método/URL/headers/body (`parseCurl` em
 * `lib/followup/api-call.ts`); o schema só valida a FORMA já decidida.
 * `https?://` apenas — mitigação estática de SSRF (a mitigação em tempo de
 * execução, contra host privado/local, mora em `ehHostBloqueadoPorSsrf`,
 * chamada de novo no momento da chamada, porque um host que hoje resolve
 * público pode não resolver assim amanhã).
 */
export const apiCallMappingSchema = z.strictObject({
  json_path: z.string().max(200),
  target_field: z.string().max(200),
});
export type ApiCallMapping = z.infer<typeof apiCallMappingSchema>;

export const apiCallConfigSchema = z.strictObject({
  method: z.enum(HTTP_METHODS).default('POST'),
  url: z
    .string()
    .max(2000)
    .refine((v) => /^https?:\/\/[^\s]+$/i.test(v.trim()), {
      message: 'a URL precisa começar com http:// ou https://',
    })
    .default('https://example.com/webhook'),
  headers: z.array(apiCallHeaderSchema).max(20).default([]),
  body: z.string().max(10_000).optional(),
  response_mapping: z.array(apiCallMappingSchema).max(50).optional(),
  actions: z.array(z.record(z.string(), z.any())).optional(),
});

/** Notificar atendente humano — 1 aviso na Central (`agent_inbox_items`), sem transferir a conversa. */
export const notifyAgentConfigSchema = z.strictObject({
  message: z.string().min(1).max(500),
  modo: z.enum(['manual', 'automatico']).optional(),
  atendente_id: z.string().optional(),
  notificar_atendente_chat: z.boolean().optional(),
  notificar_seguidores: z.boolean().optional(),
});

/** Anotação no contato — 1 nota no histórico da conversa (`conversation_notes`), sem mandar mensagem. */
export const addNoteConfigSchema = z.strictObject({
  body: z.string().min(1).max(2000),
});

/** Enviar PIX (AcassIA parity) */
export const PIX_KEY_TYPES = ['aleatoria', 'cpf', 'cnpj', 'email', 'telefone'] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

export const pixPaymentConfigSchema = z.strictObject({
  key_type: z.enum(PIX_KEY_TYPES).default('aleatoria'),
  pix_key: z.string().max(200).default(''),
  beneficiary: z.string().max(200).optional(),
  amount: z.string().max(50).optional(),
  message_text: z.string().max(1024).optional(),
  card_image_url: z.string().max(2000).optional(),
});
export type PixPaymentConfig = z.infer<typeof pixPaymentConfigSchema>;

/** Gateway de Pagamento / Cobrança (AcassIA parity) */
export const paymentGatewayConfigSchema = z.strictObject({
  currency: z.string().max(10).default('BRL'),
  amount: z.string().max(50).default('100,00'),
  open_amount: z.boolean().optional(),
  customer_name: z.string().max(200).default('{full_name}'),
  customer_phone: z.string().max(50).default('{phone_number}'),
});
export type PaymentGatewayConfig = z.infer<typeof paymentGatewayConfigSchema>;

/** Template WhatsApp (Meta) (AcassIA parity) */
export const whatsappTemplateConfigSchema = z.strictObject({
  template_name: z.string().max(200).default(''),
  /** Idioma do modelo escolhido (o nome se repete por idioma). Ausente = pt_BR. */
  language: z.string().max(20).optional(),
  /** Valor de cada campo variável, pela chave do slot (`slotKey`). Aceita {primeiro_nome} etc. */
  values: z.record(z.string(), z.string().max(1000)).optional(),
  timeout: z.number().int().min(1).max(10080).default(60),
  timeout_unit: z.enum(['Minutos', 'Horas', 'Dias']).default('Minutos'),
});
export type WhatsappTemplateConfig = z.infer<typeof whatsappTemplateConfigSchema>;

/** Pixel do Facebook / Meta CAPI (AcassIA parity) */
export const metaPixelConfigSchema = z.strictObject({
  pixel_id: z.string().max(100).default(''),
  event_type: z.string().max(100).default('Compra'),
  page_id: z.string().max(200).default(''),
  item_value: z.string().max(50).default(''),
  currency: z.string().max(10).optional().default('BRL'),
});
export type MetaPixelConfig = z.infer<typeof metaPixelConfigSchema>;

/** Voice Studio (AcassIA parity - Síntese e Clonagem de Áudio com IA) */
export const voiceStudioConfigSchema = z.strictObject({
  text: z.string().default(''),
  stability: z.number().min(0).max(1).default(0.5),
  similarity: z.number().min(0).max(1).default(0.7),
  style: z.number().min(0).max(1).default(0.5), // Sotaque
  speed: z.number().min(0.5).max(2.0).default(1.0), // Velocidade
  send_as_voice_note: z.boolean().default(true), // Enviar como áudio gravado?
  /** Provedor que sintetiza. Ausente = OpenAI (o que os fluxos salvos antes deste campo sempre usaram). */
  provider: z.enum(['openai', 'elevenlabs']).optional(),
  voice_id: z.string().default('coral'),
  voice_name: z.string().default('Coral'),
});
export type VoiceStudioConfig = z.infer<typeof voiceStudioConfigSchema>;

/** Google Sheets (ChatbotX parity - Integração com Planilhas Google) */
export const GOOGLE_SHEETS_OPERATIONS = ['insert_row', 'get_row', 'update_row', 'clear_row'] as const;
export type GoogleSheetsOperation = (typeof GOOGLE_SHEETS_OPERATIONS)[number];

export const googleSheetsMappingSchema = z.strictObject({
  column: z.string().max(100),
  value: z.string().max(1000),
  custom_field: z.string().max(100).optional(),
});
export type GoogleSheetsMapping = z.infer<typeof googleSheetsMappingSchema>;

export const googleSheetsConfigSchema = z.strictObject({
  operation: z.enum(GOOGLE_SHEETS_OPERATIONS).default('insert_row'),
  spreadsheet_id: z.string().max(500).default(''),
  sheet_name: z.string().max(200).default('Página1'),
  lookup_column: z.string().max(100).optional().default(''),
  lookup_value: z.string().max(500).optional().default(''),
  mappings: z.array(googleSheetsMappingSchema).max(50).default([]),
});
export type GoogleSheetsConfig = z.infer<typeof googleSheetsConfigSchema>;

/** Executar Código JavaScript (ChatbotX parity - Sandbox JS no Fluxo) */
export const executeCodeMappingSchema = z.strictObject({
  json_path: z.string().max(200),
  target_field: z.string().max(200),
});
export type ExecuteCodeMapping = z.infer<typeof executeCodeMappingSchema>;

export const executeCodeConfigSchema = z.strictObject({
  code: z.string().max(10_000).default('// Escreva o código JS\nreturn { status: "ok" };'),
  timeout_ms: z.number().int().min(500).max(10_000).default(3000),
  output_field: z.string().max(100).optional().default(''),
  mappings: z.array(executeCodeMappingSchema).max(50).default([]),
});
export type ExecuteCodeConfig = z.infer<typeof executeCodeConfigSchema>;

/**
 * A caixa "Início": por onde o contato entra no fluxo.
 *
 * Todos os campos são opcionais — a caixa vazia (`{}`) é a de todo fluxo que já
 * existia, e continua valendo: quem inicia esse fluxo é o gatilho do topo.
 *
 * O que RODA hoje são duas origens. WhatsApp vale para os números vinculados ao
 * fluxo (`lib/followup/gatilho-do-inicio.ts` decide, na mensagem que chega, se o
 * contato entra). Cakto: o aviso de pagamento com o evento escolhido (e, se a caixa
 * pedir, de um dos produtos) inicia o fluxo para a pessoa que já está no CRM
 * (`lib/pagamentos/compra-cakto.ts`). As outras origens são aceitas no rascunho — para a caixa poder
 * ser salva enquanto se monta — e recusadas na publicação, com o motivo
 * (`validate-publish.ts`): caixa que promete um gatilho que nada dispara é pior
 * que caixa sem gatilho.
 */
export const ORIGENS_DO_INICIO = ['whatsapp', 'crm', 'webhook', 'hotmart', 'kiwify', 'asaas', 'stripe', 'cakto'] as const;
export type OrigemDoInicio = (typeof ORIGENS_DO_INICIO)[number];
/** Eventos da origem WhatsApp — os únicos com motor. */
export const EVENTOS_WHATSAPP_DO_INICIO = ['keyword', 'message_received', 'inicio_conversa'] as const;
export type EventoWhatsappDoInicio = (typeof EVENTOS_WHATSAPP_DO_INICIO)[number];

export const triggerNodeConfigSchema = z.strictObject({
  integration: z.enum(ORIGENS_DO_INICIO).optional(),
  event: z.string().max(40).optional(),
  keyword: z.string().max(200).optional(),
  tag: z.string().max(100).optional(),
  custom_field: z.string().max(100).optional(),
  inactivity_hours: z.number().int().min(1).max(720).optional(),
  /** Origem Cakto: ID ou parte do nome do produto; ausente/vazio = qualquer produto. */
  products: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
});
export type TriggerNodeConfig = z.infer<typeof triggerNodeConfigSchema>;

/**
 * Flow node schema — discriminated union based on node type.
 * Each node type has its specific config schema.
 */
export const flowNodeSchema = z.discriminatedUnion('type', [
  // Trigger node: entry point. A config é a "porta de entrada" que o dono escolhe na caixa
  // (ver `triggerNodeConfigSchema`); vazia = fluxo iniciado só pelo gatilho do topo.
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('trigger'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: triggerNodeConfigSchema,
  }),
  // Wait node: pauses flow for a duration
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('wait'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: waitConfigSchema,
  }),
  // Condition node: branches flow based on criteria
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('condition'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: conditionConfigSchema,
  }),
  // AI Classify node: classifies messages
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('ai_classify'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: aiClassifyConfigSchema,
  }),
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('match_reply'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: matchReplyConfigSchema,
  }),
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('menu'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: menuConfigSchema,
  }),
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('attendant_route'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: attendantRouteConfigSchema,
  }),
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('repeat'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: repeatConfigSchema,
  }),
  // Collect node: uma pergunta do fluxo de atendimento (coleta um campo)
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('collect'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: collectConfigSchema,
  }),
  // Skill node: puxa uma skill instalada em paralelo ao passo
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('skill'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: skillConfigSchema,
  }),
  // Action node: sends a message
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('action'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: actionConfigSchema,
  }),
  // End node: terminal state
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('end'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: endConfigSchema,
  }),
  // A/B split node: divides traffic between 2+ weighted paths
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('ab_split'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: abSplitConfigSchema,
  }),
  // Generic AI node: free prompt -> flow variable
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('ai_generic'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: aiGenericConfigSchema,
  }),
  // External API node: generic webhook call
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('api_call'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: apiCallConfigSchema,
  }),
  // Notify agent node: opens an item in the agent inbox, no conversation transfer
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('notify_agent'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: notifyAgentConfigSchema,
  }),
  // Add note node: records a note on the contact's conversation, no message sent
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('add_note'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: addNoteConfigSchema,
  }),
  // Agent node: a configured AI agent leads the conversation until the objective, the turn limit or silence
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('agent'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: agentNodeConfigSchema,
  }),
  // Enviar PIX
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('pix_payment'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: pixPaymentConfigSchema,
  }),
  // Gateway de Pagamento / Cobrança
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('payment_gateway'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: paymentGatewayConfigSchema,
  }),
  // Template WhatsApp (Meta)
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('whatsapp_template'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: whatsappTemplateConfigSchema,
  }),
  // Pixel do Facebook / Meta CAPI
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('meta_pixel'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: metaPixelConfigSchema,
  }),
  // Voice Studio (Áudio com IA)
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('voice_studio'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: voiceStudioConfigSchema,
  }),
  // Google Sheets (Planilhas Google)
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('google_sheets'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: googleSheetsConfigSchema,
  }),
  // Executar Código JavaScript
  z.strictObject({
    id: z.string().min(1),
    type: z.literal('execute_code'),
    label: z.string().min(1).max(60),
    position: z.strictObject({
      x: z.number(),
      y: z.number(),
    }),
    config: executeCodeConfigSchema,
  }),
]);

export type FlowNode = z.infer<typeof flowNodeSchema>;

/**
 * Flow edge schema — connection between nodes.
 * Includes condition to determine when edge is traversed.
 *
 * `branch` is the v2 spelling: it names an output of the SOURCE node by its
 * stable id, so renaming what the user sees never detaches the edge.
 * `class_match` / `cond_result` are the v1 spellings — still valid, still
 * routed, emitted only by nodes that haven't declared branches. Which dialect
 * an edge should use is decided by the source node, not by the editor: see
 * `nodeBranches()`.
 */
export const flowEdgeSchema = z.strictObject({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  priority: z.number().int().default(0),
  condition: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('always') }),
    z.strictObject({
      type: z.literal('class_match'),
      value: z.string(), // e.g., 'hot', 'cold', 'no_reply'
    }),
    z.strictObject({
      type: z.literal('cond_result'),
      value: z.boolean(),
    }),
    z.strictObject({
      type: z.literal('branch'),
      branch_id: edgeBranchIdSchema,
    }),
  ]),
});

export type FlowEdge = z.infer<typeof flowEdgeSchema>;
export type FlowEdgeCondition = FlowEdge['condition'];

/**
 * Configurações do fluxo (nível do grafo, não de um nó). Opcional: um grafo
 * antigo sem `settings` continua válido e cai nos defaults.
 */
export const flowSettingsSchema = z.strictObject({
  /**
   * Quantas vezes uma pergunta pode ser feita SEM resposta antes de ser
   * encerrada como não respondida (deixa de ser feita e não bloqueia a
   * conclusão). Default 3.
   */
  max_tentativas_pergunta: z.number().int().min(1).max(10).default(3),
  /**
   * Palavras/expressões que LIGAM este fluxo: quando a mensagem do cliente
   * contém uma delas, o MOTOR inicia o fluxo (entrada por gatilho, sem depender
   * do modelo). Vazio/ausente = o fluxo só começa por `flow_start` ou roteador.
   */
  gatilhos: z.array(z.string().min(1).max(60)).max(30).optional(),
  /**
   * Em quantas horas SEM mensagem do cliente o roteiro em andamento expira
   * (0397, `fn_encerrar_roteiros_vencidos`). Ausente = 72 h. Sem prazo, um
   * roteiro abandonado voltava a perguntar semanas depois (prova do #1130).
   */
  expira_em_horas: z.number().int().min(1).max(720).optional(),
});
export type FlowSettings = z.infer<typeof flowSettingsSchema>;

/**
 * Complete flow graph schema.
 * Contains nodes and edges defining the flow automation.
 *
 * O `strictObject` valida cada nó e cada aresta SOZINHOS; o `superRefine`
 * abaixo é a catraca de INTEGRIDADE entre eles. Sem ela, um grafo com aresta
 * apontando para nó inexistente ou com ids repetidos (o defeito que o #586
 * produz no canvas) passava no `safeParse` de qualquer consumidor — salvar o
 * rascunho (`draft_graph`), carregar a versão (engine, turn-bridge, enroll,
 * silence-sweep, intervenção) e publicar. A porta é a mesma para todos: quem
 * JÁ tiver rascunho corrompido recebe o erro com o id a corrigir em vez de um
 * grafo que só quebra adiante, no meio de um disparo. Sem migração de
 * rascunho — decisão registrada na issue #699.
 */
export const flowGraphSchema = z
  .strictObject({
    nodes: z.array(flowNodeSchema).min(2).max(60),
    edges: z.array(flowEdgeSchema).max(120),
    settings: flowSettingsSchema.optional(),
  })
  .superRefine((grafo, ctx) => {
    const idsDeNo = new Set<string>();
    grafo.nodes.forEach((no, i) => {
      if (idsDeNo.has(no.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `id de nó repetido: "${no.id}"`,
          path: ['nodes', i],
        });
      }
      idsDeNo.add(no.id);
    });

    const idsDeAresta = new Set<string>();
    grafo.edges.forEach((aresta, i) => {
      if (idsDeAresta.has(aresta.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `id de aresta repetido: "${aresta.id}"`,
          path: ['edges', i],
        });
      }
      idsDeAresta.add(aresta.id);

      if (!idsDeNo.has(aresta.source)) {
        ctx.addIssue({
          code: 'custom',
          message: `aresta "${aresta.id}" aponta para nó inexistente: "${aresta.source}"`,
          path: ['edges', i],
        });
      }
      if (!idsDeNo.has(aresta.target)) {
        ctx.addIssue({
          code: 'custom',
          message: `aresta "${aresta.id}" aponta para nó inexistente: "${aresta.target}"`,
          path: ['edges', i],
        });
      }
    });
  });

export type FlowGraph = z.infer<typeof flowGraphSchema>;

/**
 * ---------------------------------------------------------------------------
 * Branch resolution — the single reader of the storage dialect
 * ---------------------------------------------------------------------------
 * Node configs differ per type and per version (v1 `classes: string[]` vs v2
 * `branches`, `combinator` vs `per_check`). Everything downstream — the canvas
 * handles, the edge panel, publish validation, the engine's routing — must go
 * through `nodeBranches()` and never read the raw shape, so the compatibility
 * cost is paid exactly once, here.
 *
 * ⚠️ MIGRAR UM NÓ DE v1 PARA v2 NÃO É SÓ TROCAR A CONFIG. `branchIdForCondition`
 * aceita, num nó v2, uma aresta legada `class_match` casando pelo RÓTULO — isso
 * existe para o canvas continuar desenhando um nó meio-migrado sem perder a
 * linha. O ROTEAMENTO não tem essa cortesia: `classEdgeMatch` (node-handlers)
 * devolve `{type:'branch'}` e `selectEdge` não casa a aresta antiga, caindo no
 * `always`. O resultado é tela correta com roteamento errado, e nada acusa.
 *
 * Portanto: dar `branches` a um nó que já tem arestas exige reescrever essas
 * arestas no MESMO instante — operação de canvas, atômica. É por isso que o
 * `ClassifyForm` ainda emite v1 de propósito; a ressalva está lá também.
 */

/**
 * What branch resolution actually reads off a node: its type and its config.
 * Written as a mapped union instead of `Pick<FlowNode, 'type' | 'config'>`
 * because `Pick` over a union flattens it and loses the correlation between the
 * two — and because the builder holds React Flow nodes, which have no
 * `position` in the shape this file expects. A full `FlowNode` is assignable.
 */
export type BranchableNode = {
  [K in NodeType]: Pick<Extract<FlowNode, { type: K }>, 'type' | 'config'>;
}[NodeType];

/** `fallback` is the mandatory catch-all: exactly one per node, never deletable in the builder. */
export type FlowBranchKind = 'match' | 'fallback';

export type FlowBranch = {
  /** Stable within the node. Reserved ids are contract-owned; the rest come from the user's config. */
  id: string;
  /**
   * Text that is ALREADY decided: what the user typed (the rule's label, the
   * class name) or a fixed term of the contract. `null` on a `per_check` branch
   * the user never named — there the sentence is COMPOSED from `check`, and
   * composing pt-br out of a rule is the vocabulary's job (`vocabulario.ts`,
   * `fraseDaCondicao`), not the contract's. This file must not grow a second
   * field/operator dictionary next to that one.
   */
  label: string | null;
  /** The rule behind a `per_check` branch, so the vocabulary can phrase it. `null` on every other branch. */
  check: ConditionCheck | null;
  kind: FlowBranchKind;
  /** The condition an edge leaving through this branch must carry — canonical for THIS node's dialect. */
  condition: FlowEdgeCondition;
};

/**
 * O prazo da Pergunta em milissegundos — `expiracao_tempo` × `expiracao_unidade`. `null` quando o
 * dono não definiu prazo: a Pergunta espera a resposta sem expirar e NÃO ganha a saída «Sem resposta».
 */
export function prazoDaPerguntaMs(config: { expiracao_tempo?: number | undefined; expiracao_unidade?: string | undefined }): number | null {
  if (config.expiracao_tempo === undefined) return null;
  const unidade = config.expiracao_unidade ?? 'minutos';
  const fator = unidade === 'segundos' ? 1_000 : unidade === 'horas' ? 3_600_000 : unidade === 'dias' ? 86_400_000 : 60_000;
  return config.expiracao_tempo * fator;
}

/** Sem prazo definido a Pergunta ainda não espera para sempre no relógio: 30 dias, e então fica parada. */
export const PERGUNTA_SEM_PRAZO_MS = 30 * 86_400_000;

/** Nó de saída ÚNICA: a aresta sai por ali sempre, e é isso que o rótulo diz. */
const FALLBACK_ALWAYS_LABEL = 'Sempre';
/**
 * Nó que JÁ tem saídas específicas. O motor só usa esta aresta quando nenhuma
 * outra serve (`selectEdge`, node-handlers), e nunca manda o lead por duas ao
 * mesmo tempo — "Sempre" ao lado de "Interessado" e "Sem resposta" prometia
 * justamente isso, e quem montava o fluxo ligava aqui a mensagem que queria
 * mandar a todo mundo.
 */
const FALLBACK_OTHERS_LABEL = 'Outros casos';
/** O mesmo escape num nó cujas saídas são REGRAS: "o resto", dito com a palavra das regras. */
const FALLBACK_NONE_LABEL = 'Nenhuma delas';
const NO_REPLY_LABEL = 'Sem resposta';
const FALLBACK_ANSWERED_LABEL = 'Respondeu';

function fallbackBranch(label: string): FlowBranch {
  return {
    id: FALLBACK_BRANCH_ID,
    label,
    check: null,
    kind: 'fallback',
    condition: { type: 'always' },
  };
}

/**
 * Every output of `node`, in the order the builder should draw the handles,
 * with the mandatory fallback last. A v1 node yields v1 conditions and a v2
 * node yields `branch` conditions — a published flow is never rewritten just
 * because the contract grew.
 */
export function nodeBranches(node: BranchableNode): FlowBranch[] {
  switch (node.type) {
    case 'condition': {
      if (node.config.branching === 'per_check') {
        const branches: FlowBranch[] = node.config.checks.flatMap((check) =>
          check.id === undefined
            ? [] // unreachable for a parsed config: 'per_check' refines every check to have an id
            : [
                {
                  id: check.id,
                  label: check.label ?? null, // null: o vocabulário monta a frase a partir de `check`
                  check,
                  kind: 'match' as const,
                  condition: { type: 'branch' as const, branch_id: check.id },
                },
              ]
        );
        return [...branches, fallbackBranch(FALLBACK_NONE_LABEL)];
      }
      return [
        {
          id: CONDITION_TRUE_BRANCH_ID,
          label: 'Sim',
          check: null,
          kind: 'match',
          condition: { type: 'cond_result', value: true },
        },
        {
          id: CONDITION_FALSE_BRANCH_ID,
          label: 'Não',
          check: null,
          kind: 'match',
          condition: { type: 'cond_result', value: false },
        },
        fallbackBranch(FALLBACK_OTHERS_LABEL),
      ];
    }

    case 'ai_classify': {
      const declared = node.config.branches;
      const classBranches: FlowBranch[] = declared
        ? declared.map((b) => ({
            id: b.id,
            label: b.label,
            check: null,
            kind: 'match' as const,
            condition: { type: 'branch' as const, branch_id: b.id },
          }))
        : node.config.classes.map((cls) => ({
            id: cls, // v1: the class string is its own branch id
            label: cls,
            check: null,
            kind: 'match' as const,
            condition: { type: 'class_match' as const, value: cls },
          }));
      return [
        ...classBranches,
        {
          id: NO_REPLY_BRANCH_ID,
          label: NO_REPLY_LABEL,
          check: null,
          kind: 'match',
          condition: declared
            ? { type: 'branch', branch_id: NO_REPLY_BRANCH_ID }
            : { type: 'class_match', value: NO_REPLY_BRANCH_ID },
        },
        fallbackBranch(FALLBACK_OTHERS_LABEL),
      ];
    }

    case 'match_reply': {
      const classBranches: FlowBranch[] = node.config.branches.map((b) => ({
        id: b.id,
        label: b.label,
        check: null,
        kind: 'match' as const,
        condition: { type: 'branch' as const, branch_id: b.id },
      }));
      return [
        ...classBranches,
        {
          id: NO_REPLY_BRANCH_ID,
          label: NO_REPLY_LABEL,
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: NO_REPLY_BRANCH_ID },
        },
        fallbackBranch(FALLBACK_OTHERS_LABEL),
      ];
    }

    case 'menu': {
      const options: FlowBranch[] = node.config.options.map((option) => ({
        id: option.id,
        label: option.label,
        check: null,
        kind: 'match' as const,
        condition: { type: 'branch' as const, branch_id: option.id },
      }));
      return [
        ...options,
        {
          id: NO_REPLY_BRANCH_ID,
          label: NO_REPLY_LABEL,
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: NO_REPLY_BRANCH_ID },
        },
        fallbackBranch(FALLBACK_OTHERS_LABEL),
      ];
    }

    case 'attendant_route':
      return [
        {
          id: 'assigned',
          label: 'Atendido por uma pessoa',
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: 'assigned' },
        },
        {
          id: 'timeout',
          label: 'Sem atendente no prazo',
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: 'timeout' },
        },
        fallbackBranch(FALLBACK_OTHERS_LABEL),
      ];

    case 'ab_split': {
      const branches: FlowBranch[] = node.config.branches.map((b) => ({
        id: b.id,
        label: `${b.label} (${b.percent}%)`,
        check: null,
        kind: 'match' as const,
        condition: { type: 'branch' as const, branch_id: b.id },
      }));
      return [...branches, fallbackBranch(FALLBACK_OTHERS_LABEL)];
    }

    case 'repeat':
      return [
        {
          id: REPEAT_BODY_BRANCH_ID,
          label: 'Próxima volta',
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: REPEAT_BODY_BRANCH_ID },
        },
        {
          id: REPEAT_DONE_BRANCH_ID,
          label: 'Acabou',
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: REPEAT_DONE_BRANCH_ID },
        },
        fallbackBranch(FALLBACK_OTHERS_LABEL),
      ];

    case 'agent':
      return [
        {
          id: AGENT_CONCLUDED_BRANCH_ID,
          label: 'Cumpriu o objetivo',
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: AGENT_CONCLUDED_BRANCH_ID },
        },
        {
          id: AGENT_LIMIT_BRANCH_ID,
          label: 'Passou do limite de turnos',
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: AGENT_LIMIT_BRANCH_ID },
        },
        {
          id: AGENT_SILENCE_BRANCH_ID,
          label: 'Ficou em silêncio',
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: AGENT_SILENCE_BRANCH_ID },
        },
        fallbackBranch(FALLBACK_OTHERS_LABEL),
      ];

    case 'collect': {
      // Pergunta: «Respondeu» é a saída de sempre. Só com PRAZO ganha a saída «Sem resposta» — e
      // nenhuma das duas precisa estar ligada: sem ligação o lead fica parado aqui, porque o funil
      // só avança até onde foi montado (ver `park` em node-handlers.ts).
      if (prazoDaPerguntaMs(node.config) === null) return [fallbackBranch(FALLBACK_ANSWERED_LABEL)];
      return [
        {
          id: NO_REPLY_BRANCH_ID,
          label: NO_REPLY_LABEL,
          check: null,
          kind: 'match',
          condition: { type: 'branch', branch_id: NO_REPLY_BRANCH_ID },
        },
        fallbackBranch(FALLBACK_ANSWERED_LABEL),
      ];
    }

    default:
      return [fallbackBranch(FALLBACK_ALWAYS_LABEL)];
  }
}

/**
 * Which branch of `source` an edge condition serves, or `null` when it names
 * nothing on that node (a rule deleted while an edge still pointed at it —
 * publish validation's job to surface, not the parser's: rejecting it at parse
 * time would make a half-built draft unsaveable).
 * Accepts both dialects so a v2 node that still carries a leftover v1 edge
 * resolves instead of silently losing its route.
 */
export function branchIdForCondition(
  source: BranchableNode | undefined,
  condition: FlowEdgeCondition
): string | null {
  if (condition.type === 'always') return FALLBACK_BRANCH_ID;
  if (source === undefined) {
    return condition.type === 'branch'
      ? condition.branch_id
      : condition.type === 'class_match'
        ? condition.value
        : condition.value
          ? CONDITION_TRUE_BRANCH_ID
          : CONDITION_FALSE_BRANCH_ID;
  }

  const branches = nodeBranches(source);
  if (condition.type === 'branch') {
    return branches.some((b) => b.id === condition.branch_id) ? condition.branch_id : null;
  }
  if (condition.type === 'class_match') {
    // v1 spelling: the value is the branch id on a v1 node and the LABEL on a v2 one.
    const byId = branches.find((b) => b.id === condition.value);
    if (byId) return byId.id;
    const byLabel = branches.find((b) => b.kind === 'match' && b.label === condition.value);
    return byLabel?.id ?? null;
  }
  const id = condition.value ? CONDITION_TRUE_BRANCH_ID : CONDITION_FALSE_BRANCH_ID;
  return branches.some((b) => b.id === id) ? id : null;
}

/** The condition an edge must carry to leave `node` through `branchId` — `null` if no such branch. */
export function conditionForBranch(node: BranchableNode, branchId: string): FlowEdgeCondition | null {
  return nodeBranches(node).find((b) => b.id === branchId)?.condition ?? null;
}
