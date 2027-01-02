import { execFileSync } from "node:child_process";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * G1-02 — RLS isolation invariant.
 *
 * Runs against the ephemeral Postgres container started by scripts/test-db.sh
 * (baseline.sql already applied). Seeds 2 orgs + 1 user each, then proves that
 * a user of org A sees ZERO rows of org B in conversations / messages /
 * contacts / crm_leads under RLS, with JWT claims simulated via
 * set_config('request.jwt.claims', ...) — the same auth.uid() /
 * fn_user_org_ids() path production policies use.
 */

const container = process.env.TEST_DB_CONTAINER;
if (!container) {
  throw new Error(
    "TEST_DB_CONTAINER not set — run this suite via `pnpm test:db` (scripts/test-db.sh)",
  );
}
const containerName: string = container;

/** Runs a SQL script in ONE psql session inside the container; returns stdout (tuples-only). */
function sql(script: string): string {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      containerName,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-tA",
      "-f",
      "-",
    ],
    { input: script, encoding: "utf8" },
  ).trim();
}

// Fixed UUIDs make the seed idempotent (on conflict do nothing).
const ORG_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ORG_B = "bbbbbbbb-0000-4000-8000-000000000002";
const USER_A = "aaaaaaaa-1111-4000-8000-000000000001";
const USER_B = "bbbbbbbb-1111-4000-8000-000000000002";
const SESS_A = "aaaaaaaa-2222-4000-8000-000000000001";
const SESS_B = "bbbbbbbb-2222-4000-8000-000000000002";

/**
 * Runs SELECTs as the `authenticated` role with the given user's JWT claims,
 * exactly how PostgREST/Supabase set them: session role + request.jwt.claims.
 */
function countAs(userId: string, countQuery: string): number {
  const out = sql(`
    set role authenticated;
    select set_config('request.jwt.claims', '{"sub":"${userId}"}', false);
    ${countQuery}
  `);
  // Output lines: set_config echo, then the count (last line).
  const lines = out.split("\n");
  const last = lines[lines.length - 1];
  if (last === undefined || !/^\d+$/.test(last)) {
    throw new Error(`unexpected psql output: ${out}`);
  }
  return Number(last);
}

function seedOrg(org: string, user: string, sess: string, tag: string): string {
  // No real PII: synthetic emails/names only (LGPD).
  return `
    insert into auth.users (id, email) values ('${user}', 'rls-${tag}@invariant.test')
      on conflict (id) do nothing;
    insert into public.organizations (id, slug, legal_name, display_name)
      values ('${org}', 'rls-inv-${tag}', 'RLS Invariant ${tag}', 'RLS ${tag}')
      on conflict (id) do nothing;
    insert into public.user_organizations (user_id, organization_id, role, accepted_at)
      values ('${user}', '${org}', 'agent', now())
      on conflict do nothing;
    insert into public.channel_sessions (id, organization_id, waha_session_name, webhook_secret_encrypted)
      values ('${sess}', '${org}', 'rls-inv-${tag}', '\\x00'::bytea)
      on conflict (id) do nothing;
  `;
}

beforeAll(() => {
  sql(seedOrg(ORG_A, USER_A, SESS_A, "a") + seedOrg(ORG_B, USER_B, SESS_B, "b"));
  // Contact → conversation → message + pipeline → stage → lead, per org.
  sql(`
    do $seed$
    declare
      v_org uuid;
      v_sess uuid;
      v_contact uuid;
      v_conv uuid;
      v_pipe uuid;
      v_stage uuid;
      v_agent uuid;
      v_version uuid;
      v_case uuid;
      v_boundary jsonb;
      v_attendant uuid;
      v_account uuid;
      v_method uuid;
      v_event_type uuid;
      v_sale uuid;
      v_camp    uuid;
      v_sale_item uuid;
    begin
      foreach v_org in array array['${ORG_A}'::uuid, '${ORG_B}'::uuid] loop
        select id into v_sess from public.channel_sessions where organization_id = v_org limit 1;

        select id into v_contact from public.contacts
          where organization_id = v_org and display_name = 'RLS Invariant Contact';
        if v_contact is null then
          insert into public.contacts (organization_id, display_name)
            values (v_org, 'RLS Invariant Contact') returning id into v_contact;
        end if;

        select id into v_conv from public.conversations
          where organization_id = v_org and contact_id = v_contact;
        if v_conv is null then
          insert into public.conversations (organization_id, contact_id, channel_session_id)
            values (v_org, v_contact, v_sess) returning id into v_conv;
        end if;

        if not exists (select 1 from public.messages where organization_id = v_org) then
          insert into public.messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, body)
            values (v_org, v_conv, v_sess, v_contact, 'text', 'inbound', 'rls invariant probe');
        end if;

        -- 0227: sugestões contêm texto privado da conversa. Os dois tenants
        -- recebem uma linha real, com todos os FKs e a fronteira canônica.
        -- A prova abaixo usa JWT authenticated; não é só inspeção de policy.
        if not exists (select 1 from public.ai_reply_drafts where organization_id = v_org) then
          v_boundary := public.fn_service_begin(v_org, v_contact);
          v_conv := (v_boundary->>'conversation_id')::uuid;
          insert into public.ai_agents (organization_id, name, system_prompt, operation_mode)
            values (v_org, 'RLS Invariant Assistant', 'RLS invariant private prompt', 'assisted')
            returning id into v_agent;
          insert into public.ai_agent_versions
            (organization_id, agent_id, version_number, system_prompt, provider, model, channel_session_id, status)
            values (v_org, v_agent, 1, 'RLS invariant private prompt', 'anthropic', 'rls-test-model', v_sess, 'published')
            returning id into v_version;
          update public.ai_agents set published_version_id = v_version
            where organization_id = v_org and id = v_agent;
          insert into public.ai_reply_drafts
            (organization_id, conversation_id, contact_id, agent_id, agent_version_id,
             channel_session_id, service_boundary, context_revision, operation_revision,
             status, original_body)
            values (v_org, v_conv, v_contact, v_agent, v_version, v_sess, v_boundary,
              (select reply_context_revision from public.conversations where organization_id = v_org and id = v_conv),
              (select operation_revision from public.ai_agents where organization_id = v_org and id = v_agent),
              'pending', 'RLS invariant private reply');
        end if;

        -- migration 0904 — o brief de anúncio: qual "consciência" (nível, desejo/dor,
        -- medo oculto, promessa) o agente aplica a quem chegou por aquele ad_id. Texto
        -- privado do dono sobre a estratégia de venda de cada anúncio; vazar entre
        -- organizações entregaria ao vizinho o ângulo de copy e a promessa exatos.
        -- Resolve o agente pelo nome em vez de reusar v_agent, que só é atribuído
        -- dentro do bloco condicional acima — robusto a reexecução idempotente.
        if not exists (select 1 from public.ai_agent_ad_briefs where organization_id = v_org) then
          select id into v_agent from public.ai_agents
            where organization_id = v_org and name = 'RLS Invariant Assistant' limit 1;
          insert into public.ai_agent_ad_briefs
            (organization_id, agent_id, rotulo, ad_id, nivel, desejo_ou_dor)
            values (v_org, v_agent, 'RLS Invariant Ad Brief', 'rls-invariant-ad-brief',
                    'sabe_do_problema', 'RLS invariant private desire');
        end if;

        -- 0281: a conversa INTERNA da equipe com a IA sobre um caso. Guarda o
        -- texto que a pessoa perguntou e a resposta que a IA deu sobre um
        -- contato identificável — vazar entre organizações entregaria ao
        -- vizinho a deliberação inteira sobre um cliente que não é dele.
        --
        -- ⚠️ ARMADILHA DESTA SEMENTE, escrita para o próximo não cair nela: o
        -- controle positivo só passa porque a conversa semeada tem
        -- 'assigned_to_user_id' NULO e o default de 'visibility_mode' é
        -- 'own_and_unassigned'. A policy desta tabela chama
        -- 'fn_can_view_conversation', e o usuário semeado aqui é 'agent' — quem
        -- atribuir a conversa a OUTRA pessoa neste seed deixa o caso vermelho
        -- por ACERTO, e a "correção" natural seria afrouxar a policy. O eixo de
        -- visibilidade (que é a razão de a tabela existir com 'conversation_id'
        -- dentro) é medido em 'conversa-do-caso-visibilidade.test.ts', com
        -- organização em 'visibility_mode = 'own'' e dois atendentes.
        if not exists (select 1 from public.agent_case_chat_messages where organization_id = v_org) then
          select id into v_case from public.agent_cases
            where organization_id = v_org and conversation_id = v_conv limit 1;
          if v_case is null then
            insert into public.agent_cases (organization_id, conversation_id, title, summary, blocker)
              values (v_org, v_conv, 'RLS Invariant Case', 'RLS invariant private summary',
                      'RLS invariant private blocker')
              returning id into v_case;
          end if;
          insert into public.agent_case_chat_messages
            (organization_id, case_id, conversation_id, contact_id, turn_id, author_kind, body)
          values
            (v_org, v_case, v_conv, v_contact, gen_random_uuid(), 'human',
             'RLS invariant private question');
        end if;

        -- 0291: a passagem do atendimento para uma pessoa. A coluna body é a
        -- narrativa que a IA escreveu sobre o cliente, e notes são as palavras
        -- literais dele — vazar entre organizações entrega ao vizinho o
        -- atendimento inteiro de alguém que não é cliente dele.
        -- (sem crase nesta prosa: o bloco inteiro é um template literal de JS.)
        --
        -- ⚠️ A MESMA ARMADILHA da semente acima: o controle positivo só passa
        -- porque 'v_conv' está SEM dono e o default de 'visibility_mode' é
        -- 'own_and_unassigned'. Atribuir a conversa aqui deixa o caso vermelho
        -- por ACERTO, e a "correção" natural seria afrouxar a policy.
        if not exists (select 1 from public.passagens_de_atendimento where organization_id = v_org) then
          insert into public.passagens_de_atendimento
            (organization_id, contact_id, conversation_id, motor, origem, motivo_codigo, body, notes)
          values
            (v_org, v_contact, v_conv, 'engine', 'pedido_explicito', 'requested_human',
             'RLS invariant private briefing', 'RLS invariant literal words');
        end if;

        select id into v_pipe from public.crm_pipelines
          where organization_id = v_org and slug = 'rls-inv';
        if v_pipe is null then
          insert into public.crm_pipelines (organization_id, name, slug)
            values (v_org, 'RLS Invariant', 'rls-inv') returning id into v_pipe;
        end if;

        select id into v_stage from public.crm_stages
          where organization_id = v_org and pipeline_id = v_pipe and slug = 'novo';
        if v_stage is null then
          insert into public.crm_stages (organization_id, pipeline_id, name, slug, position)
            values (v_org, v_pipe, 'Novo', 'novo', 1000) returning id into v_stage;
        end if;

        if not exists (select 1 from public.crm_leads where organization_id = v_org) then
          insert into public.crm_leads (organization_id, pipeline_id, stage_id, title)
            values (v_org, v_pipe, v_stage, 'RLS invariant lead');
        end if;

        if not exists (select 1 from public.org_guardrail_layers where organization_id = v_org) then
          insert into public.org_guardrail_layers (organization_id, layer, enabled)
            values (v_org, 'jailbreak', true);
        end if;

        if not exists (select 1 from public.org_memory_versions where organization_id = v_org) then
          insert into public.org_memory_versions (organization_id, version_number, content)
            values (v_org, 1, 'RLS invariant memory doc');
        end if;

        if not exists (select 1 from public.org_memory_entries where organization_id = v_org) then
          insert into public.org_memory_entries (organization_id, title, body, source)
            values (v_org, 'RLS invariant entry', 'RLS invariant body', 'manual');
        end if;

        if not exists (select 1 from public.skill_activations where organization_id = v_org) then
          insert into public.skill_activations (organization_id, skill_name, trigger)
            values (v_org, 's', 'hard');
        end if;

        if not exists (select 1 from public.ai_routers where organization_id = v_org) then
          insert into public.ai_routers (organization_id, name, channel_session_id)
            values (v_org, 'RLS Invariant Router', v_sess);
        end if;

        if not exists (select 1 from public.ai_router_decisions where organization_id = v_org) then
          insert into public.ai_router_decisions (organization_id, outcome)
            values (v_org, 'no_match');
        end if;

        if not exists (select 1 from public.knowledge_searches where organization_id = v_org) then
          insert into public.knowledge_searches (organization_id, hits, top_score, threshold)
            values (v_org, 1, 0.81, 0.72);
        end if;

        -- contact_field_proposals (migration 0123): a fila guarda e-mail e
        -- telefone que o cliente DITOU na conversa — PII crua, e a tabela nasce
        -- com CRUD inteiro para "authenticated" (o ALTER DEFAULT PRIVILEGES do
        -- baseline vale para todo objeto criado no apêndice). A única coisa
        -- entre o tenant A e o e-mail do cliente do tenant B é a policy.
        if not exists (select 1 from public.contact_field_proposals where organization_id = v_org) then
          insert into public.contact_field_proposals
            (organization_id, contact_id, campo, valor_proposto, expires_at)
            values (v_org, v_contact, 'email', 'rls-invariant@exemplo.test', now() + interval '7 days');
        end if;

        -- área do cliente (0928): o que a equipe LÊ. As três tabelas só do servidor
        -- (códigos, diário, perguntas) são provadas em area-do-cliente-rls.test.ts.
        if not exists (select 1 from public.area_servicos where organization_id = v_org) then
          insert into public.area_servicos (organization_id, nome, preco_cents, link_checkout)
            values (v_org, 'Serviço de invariante', 100, 'https://exemplo.test/pagar');
        end if;
        if not exists (select 1 from public.area_convites where organization_id = v_org) then
          insert into public.area_convites (organization_id, contact_id, token_hash, expires_at)
            values (v_org, v_contact, 'convite-' || v_org::text, now() + interval '30 days');
        end if;
        if not exists (select 1 from public.area_sessoes where organization_id = v_org) then
          insert into public.area_sessoes (organization_id, contact_id, token_hash, origem, expires_at)
            values (v_org, v_contact, 'sessao-' || v_org::text, 'convite', now() + interval '90 days');
        end if;
        if not exists (select 1 from public.area_eventos where organization_id = v_org) then
          insert into public.area_eventos (organization_id, contact_id, tipo)
            values (v_org, v_contact, 'entrou');
        end if;
        if not exists (select 1 from public.area_assinaturas where organization_id = v_org) then
          insert into public.area_assinaturas (organization_id, contact_id, valido_ate)
            values (v_org, v_contact, now() + interval '30 days');
        end if;
        -- 0934: as etapas que a pessoa marcou (a equipe lê o progresso).
        if not exists (select 1 from public.area_etapas_feitas where organization_id = v_org) then
          insert into public.area_etapas_feitas (organization_id, contact_id, servico_id, indice)
            select v_org, v_contact, sv.id, 0 from public.area_servicos sv where sv.organization_id = v_org limit 1;
        end if;
        if not exists (select 1 from public.area_mensagens where organization_id = v_org) then
          insert into public.area_mensagens (organization_id, contact_id, autor, texto)
            values (v_org, v_contact, 'cliente', 'mensagem de invariante');
        end if;
        if not exists (select 1 from public.area_conteudos where organization_id = v_org) then
          insert into public.area_conteudos (organization_id, mes, titulo, texto)
            values (v_org, date_trunc('month', now())::date, 'Conteúdo de invariante', 'texto');
        end if;
        -- 0941: as simpatias (catálogo) e os pedidos "o templo faz por mim" — a equipe lê os dois.
        if not exists (select 1 from public.area_simpatias where organization_id = v_org) then
          insert into public.area_simpatias (organization_id, titulo, intencao, passos)
            values (v_org, 'Simpatia de invariante', 'intenção', 'passo');
        end if;
        if not exists (select 1 from public.area_simpatias_pedidos where organization_id = v_org) then
          insert into public.area_simpatias_pedidos (organization_id, contact_id, titulo, valor_cents, pago_at)
            values (v_org, v_contact, 'Simpatia de invariante', 2700, now());
        end if;
        -- 0942: a sinastria do quiz — a equipe lê.
        if not exists (select 1 from public.area_sinastrias where organization_id = v_org) then
          insert into public.area_sinastrias (organization_id, contact_id, nome_dela, nascimento_dela, nome_dele, nascimento_dele, segredo_hash, preco_cents)
            values (v_org, v_contact, 'Ana', '1990-05-01', 'João', '1988-09-30', repeat('b', 64), 3700);
        end if;
        -- 0943: os quizzes de uma pessoa — a equipe lê.
        if not exists (select 1 from public.area_quiz_pedidos where organization_id = v_org) then
          insert into public.area_quiz_pedidos (organization_id, contact_id, tipo, nome, nascimento, segredo_hash, preco_cents)
            values (v_org, v_contact, 'prosperidade', 'Ana', '1990-05-01', repeat('c', 64), 2700);
        end if;
        -- 0944: o funil dos quizzes da página — a equipe lê.
        if not exists (select 1 from public.area_quiz_passos where organization_id = v_org) then
          insert into public.area_quiz_passos (organization_id, visita, quiz, passo)
            values (v_org, gen_random_uuid(), 'caminhos', 'abriu');
        end if;
        if not exists (select 1 from public.area_quiz_visitas where organization_id = v_org) then
          insert into public.area_quiz_visitas (organization_id, visita, quiz, passo)
            values (v_org, gen_random_uuid(), 'caminhos', 'abriu');
        end if;
        -- 0955: a entrada pelo plano de 7 dias — a equipe lê.
        if not exists (select 1 from public.area_entradas where organization_id = v_org) then
          insert into public.area_entradas (organization_id, contact_id, nome, nascimento, foco, segredo_hash)
            values (v_org, v_contact, 'Ana', '1990-05-01', 'amor', repeat('d', 64));
        end if;

        if not exists (select 1 from public.catalog_products where organization_id = v_org) then
          insert into public.catalog_products
            (organization_id, codigo, nome, preco_cents)
            values (v_org, 'RLS-' || v_org::text, 'Produto de invariante', 100);
        end if;

        -- crm_tasks (migration 0210): o que o time combinou fazer, com prazo.
        -- Entra COM o vínculo de lead porque a tarefa presa a um negócio é o
        -- caso que cruza duas tabelas tenant-aware — se a policy vazasse, o
        -- vizinho leria o combinado E o ponteiro para o funil dele.
        -- (sem crase nesta prosa: o bloco inteiro é um template literal de JS.)
        if not exists (select 1 from public.crm_tasks where organization_id = v_org) then
          insert into public.crm_tasks (organization_id, title, lead_id)
            values (v_org, 'RLS invariant task',
                    (select id from public.crm_leads where organization_id = v_org limit 1));
        end if;

        -- publicacoes (0976): um post agendado no calendário da org.
        if not exists (select 1 from public.publicacoes where organization_id = v_org) then
          insert into public.publicacoes (organization_id, texto, formato, contas, agendado_para)
            values (v_org, 'RLS invariant post', 'post', array[gen_random_uuid()], now() + interval '1 day');
        end if;

        -- criativos (0979): um ângulo guardado pelo Estúdio de criativos da org.
        if not exists (select 1 from public.criativos where organization_id = v_org) then
          insert into public.criativos (organization_id, codigo, angulo)
            values (v_org, 'CR-' || upper(substr(md5(v_org::text), 1, 5)), '{}'::jsonb);
        end if;

        -- criativos_raio_x (0997): o raio-x de um vídeo de anúncio da org.
        if not exists (select 1 from public.criativos_raio_x where organization_id = v_org) then
          insert into public.criativos_raio_x (organization_id, meta_ad_id, nome)
            values (v_org, '1234567890', 'RLS invariant');
        end if;

        -- posts_numeros (1001): os números de um post orgânico da org.
        if not exists (select 1 from public.posts_numeros where organization_id = v_org) then
          insert into public.posts_numeros (organization_id, conta_ref, media_id, tipo, publicado_em)
            values (v_org, 'conta', 'post-' || v_org::text, 'reels', now());
        end if;

        -- a vigia de concorrentes (1008): uma marca e um anúncio dela.
        if not exists (select 1 from public.concorrentes where organization_id = v_org) then
          with m as (
            insert into public.concorrentes (organization_id, nome) values (v_org, 'RLS invariant') returning id
          )
          insert into public.concorrente_anuncios (organization_id, concorrente_id, dissecacao)
            select v_org, m.id, '{}'::jsonb from m;
        end if;

        -- piloto de tráfego (0983): a memória — linha do tempo, ficha do dia e decisão em sombra.
        if not exists (select 1 from public.ads_linha_do_tempo where organization_id = v_org) then
          insert into public.ads_linha_do_tempo (organization_id, conta_id, ocorrido_em, evento, chave)
            values (v_org, 'act_123456', now(), 'update_campaign_run_status', 'rls-' || v_org::text);
        end if;
        if not exists (select 1 from public.ads_piloto_fichas where organization_id = v_org) then
          insert into public.ads_piloto_fichas (organization_id, conta_id, dia, modo, ficha, texto)
            values (v_org, 'act_123456', current_date, 'sombra', '{}'::jsonb, 'RLS invariant');
        end if;
        if not exists (select 1 from public.ads_piloto_decisoes where organization_id = v_org) then
          insert into public.ads_piloto_decisoes (organization_id, conta_id, dia, modo, objeto_tipo, objeto_id, acao, motivo)
            values (v_org, 'act_123456', current_date, 'sombra', 'anuncio', '1', 'pausar', 'RLS invariant');
        end if;
        -- laboratório do piloto (0984): o diário de testes de criativo.
        if not exists (select 1 from public.ads_piloto_testes where organization_id = v_org) then
          insert into public.ads_piloto_testes (organization_id, conta_id, anuncio_original_id, hipotese, regra_de_parada)
            values (v_org, 'act_123456', '123456', 'RLS invariant', 'RLS invariant');
        end if;

        -- voice_calls (0232): a chamada pendurada na sessão de canal da org.
        -- O wacalls_call_id varia por organizacao porque a tabela tem
        -- unique (organization_id, wacalls_call_id) — mesmo cuidado do endpoint
        -- de push_subscriptions logo abaixo.
        -- (sem crase nesta prosa: o bloco inteiro é um template literal de JS.)
        if not exists (select 1 from public.voice_calls where organization_id = v_org) then
          insert into public.voice_calls
            (organization_id, channel_session_id, contact_id, wacalls_call_id,
             direction, peer_phone, status)
            values (v_org, v_sess, v_contact, 'rls-' || v_org::text,
                    'inbound', '5511900000000', 'ended');
        end if;

        -- org_voice_calls (0236): o opt-in da chamada de voz, uma linha por
        -- organizacao. A PK e o proprio organization_id, entao a semente e
        -- idempotente por construcao — mas o if not exists fica pelo mesmo
        -- motivo das vizinhas: o seed roda duas vezes, uma por org.
        if not exists (select 1 from public.org_voice_calls where organization_id = v_org) then
          insert into public.org_voice_calls (organization_id, enabled)
            values (v_org, false);
        end if;

        if not exists (select 1 from public.push_subscriptions where organization_id = v_org) then
          insert into public.push_subscriptions
            (organization_id, user_id, endpoint, p256dh, auth)
            values (
              v_org,
              case when v_org = '${ORG_A}'::uuid then '${USER_A}'::uuid else '${USER_B}'::uuid end,
              'https://push.example.test/rls-' || v_org::text,
              'p256dh-rls',
              'auth-rls'
            );
        end if;

        -- voip_trunk_settings (migration 0349): credenciais do trunk SIP da
        -- organizacao. PK e o proprio organization_id (um trunk por org), e a
        -- senha cifrada tem o MESMO esquema de ai_provider_credentials -- os
        -- bytea aqui sao so preenchimento minimo pra satisfazer os NOT NULL,
        -- nunca material real.
        if not exists (select 1 from public.voip_trunk_settings where organization_id = v_org) then
          insert into public.voip_trunk_settings
            (organization_id, host, username, password_encrypted, password_iv, password_tag, password_last4, endpoint_name)
            values (v_org, 'sip.rls-invariant.test', 'rls-user', '\\x00'::bytea, '\\x00'::bytea, '\\x00'::bytea, '0000', 'org-' || v_org::text || '-trunk-endpoint');
        end if;

        -- phone_numbers (SIP module, #677): numeros (DID) que a org cadastrou
        -- pra receber ligacoes. 'number' e UNIQUE global, entao cada org
        -- precisa de um valor distinto -- sufixado pelo proprio v_org.
        if not exists (select 1 from public.phone_numbers where organization_id = v_org) then
          insert into public.phone_numbers (organization_id, number, trunk_endpoint)
            values (v_org, 'rls-' || v_org::text, 'trunk-endpoint');
        end if;

        if not exists (select 1 from public.ai_provider_credentials where organization_id = v_org) then
          insert into public.ai_provider_credentials
            (organization_id, provider, label, api_key_encrypted, api_key_iv, api_key_tag, api_key_last4)
            values (v_org, 'anthropic', 'rls-invariant', '\\x00'::bytea, '\\x00'::bytea, '\\x00'::bytea, '0000');
        end if;

        -- ─── o módulo financeiro (migrations 0350-0357) ──────────────────
        --
        -- Dez tabelas que guardam o que a organização fatura, para quem, por
        -- quanto, e quanto cada pessoa levou de comissão. Vazar qualquer uma
        -- entrega ao vizinho o faturamento inteiro: quanto a clínica ao lado
        -- cobra por consulta, quanto o atendente dela ganha, e quais clientes
        -- pagaram. A LEITURA das dez é org-scoped SEM gate de papel (o 'agent'
        -- semeado aqui é controle positivo válido); a ESCRITA exige 'manager'
        -- no catálogo e 'agent' na comanda, e esse segundo eixo NÃO é medido
        -- aqui. (sem crase nesta prosa: o bloco inteiro é um template literal
        -- de JS.)
        select user_id into v_attendant from public.user_organizations
          where organization_id = v_org limit 1;

        if not exists (select 1 from public.financial_accounts where organization_id = v_org) then
          insert into public.financial_accounts (organization_id, name, kind)
            values (v_org, 'RLS Invariant Caixa', 'cash');
        end if;
        select id into v_account from public.financial_accounts
          where organization_id = v_org limit 1;

        if not exists (select 1 from public.account_plans where organization_id = v_org) then
          insert into public.account_plans (organization_id, name, direction)
            values (v_org, 'RLS Invariant Servicos', 'in');
        end if;

        if not exists (select 1 from public.payment_methods where organization_id = v_org) then
          insert into public.payment_methods (organization_id, name, account_id)
            values (v_org, 'RLS Invariant Dinheiro', v_account);
        end if;
        select id into v_method from public.payment_methods
          where organization_id = v_org limit 1;

        -- O tipo de evento é o catálogo de serviços deste produto, e é o alvo
        -- da regra de comissão e do item da comanda.
        select id into v_event_type from public.calendar_event_types
          where organization_id = v_org and slug = 'rls-inv';
        if v_event_type is null then
          insert into public.calendar_event_types (organization_id, name, slug, duration_minutes)
            values (v_org, 'RLS Invariant Servico', 'rls-inv', 30)
            returning id into v_event_type;
        end if;

        if not exists (select 1 from public.commission_rules where organization_id = v_org) then
          insert into public.commission_rules
            (organization_id, attendant_user_id, event_type_id, percent)
            values (v_org, v_attendant, v_event_type, 10);
        end if;

        if not exists (select 1 from public.recurring_entries where organization_id = v_org) then
          insert into public.recurring_entries
            (organization_id, name, account_id, direction, amount_cents, day_of_month)
            values (v_org, 'RLS Invariant Aluguel', v_account, 'out', 100000, 5);
        end if;

        -- A comanda e o que pende dela. Inserida DIRETO, e não por
        -- fn_finalizar_comanda: o que se prova aqui é a cerca da LINHA, e
        -- passar pela função amarraria esta semente ao comportamento dela.
        if not exists (select 1 from public.sales where organization_id = v_org) then
          insert into public.sales
            (organization_id, number, contact_id, attendant_user_id, payment_method_id,
             status, total_cents)
            values (v_org, 1, v_contact, v_attendant, v_method, 'open', 5000);
        end if;
        select id into v_sale from public.sales where organization_id = v_org limit 1;

        if not exists (select 1 from public.sale_items where organization_id = v_org) then
          insert into public.sale_items
            (organization_id, sale_id, event_type_id, description, attendant_user_id,
             unit_price_cents, total_cents, commission_percent)
            values (v_org, v_sale, v_event_type, 'RLS Invariant Servico', v_attendant,
                    5000, 5000, 10);
        end if;
        select id into v_sale_item from public.sale_items where organization_id = v_org limit 1;

        if not exists (select 1 from public.commissions where organization_id = v_org) then
          insert into public.commissions
            (organization_id, sale_item_id, attendant_user_id, percent, amount_cents)
            values (v_org, v_sale_item, v_attendant, 10, 500);
        end if;

        if not exists (select 1 from public.financial_entries where organization_id = v_org) then
          insert into public.financial_entries
            (organization_id, account_id, sale_id, direction, amount_cents, description, origin)
            values (v_org, v_account, v_sale, 'in', 5000, 'RLS invariant recebimento', 'sale');
        end if;

        if not exists (select 1 from public.loyalty_ledger where organization_id = v_org) then
          insert into public.loyalty_ledger
            (organization_id, contact_id, points, reason, sale_id)
            values (v_org, v_contact, 5, 'RLS invariant ponto', v_sale);
        end if;

        -- migration 0372 — a conexão com o PostgreSQL externo. As três colunas
        -- de senha são bytea not null e a cifra é do APP (AES-GCM), não do
        -- banco: aqui vai um envelope QUALQUER, porque o que se mede é a cerca
        -- de organização, não a cifra. O SELECT lido pelo caso abaixo é o da
        -- TABELA-base; a view _safe é security_invoker e herda esta mesma
        -- RLS, então provar a base prova as duas.
        if not exists (select 1 from public.external_db_connections where organization_id = v_org) then
          insert into public.external_db_connections
            (organization_id, label, host, port, database_name, username,
             password_encrypted, password_iv, password_tag)
            values (v_org, 'RLS invariant fonte externa', 'db.invariante.interno', 5432,
                    'outro_crm', 'leitor',
                    '\\x00'::bytea, '\\x000000000000000000000000'::bytea,
                    '\\x00000000000000000000000000000000'::bytea);
        end if;

        -- migrations 0374/0375 -- a campanha e quem ela alcancou. A tabela
        -- campaigns NAO entra na lista de TABLES porque nao tem FK para
        -- contacts; as duas que guardam pessoa, sim. channel_session_id e
        -- obrigatorio e reusa a sessao que esta semente ja criou.
        if not exists (select 1 from public.campaigns where organization_id = v_org) then
          -- um id por ORGANIZACAO: o loop roda para as duas, e um uuid sorteado
          -- na declaracao seria o MESMO nas duas voltas (campaigns_pkey).
          v_camp := gen_random_uuid();
          insert into public.campaigns
            (id, organization_id, name, channel_session_id, base_legal, lia_ref)
            values (v_camp, v_org, 'RLS invariant campanha', v_sess,
                    'legitimate_interest', 'LIA-RLS-INVARIANTE');

          insert into public.campaign_recipients
            (organization_id, campaign_id, contact_id, recipient_address, rendered_body)
            values (v_org, v_camp, v_contact, '+5500000000000', 'RLS invariant mensagem');

          insert into public.campaign_suppressions
            (organization_id, contact_id, recipient_address_hash, address_tail, reason)
            values (v_org, v_contact, md5(v_org::text || 'rls-invariante'), '0000', 'RLS invariant');

          -- o texto salvo e o pool de numeros da campanha: as duas sao
          -- tenant-aware e entram na lista abaixo pelo mesmo motivo.
          insert into public.campaign_templates
            (organization_id, name, body)
            values (v_org, 'RLS invariant modelo', 'RLS invariant corpo');

          insert into public.campaign_channel_sessions
            (organization_id, campaign_id, channel_session_id)
            values (v_org, v_camp, v_sess);
        end if;

        -- migration 0962 -- os numeros extras do agente. Reusa o agente e a
        -- sessao que esta semente ja criou.
        if not exists (select 1 from public.ai_agent_numeros where organization_id = v_org) then
          insert into public.ai_agent_numeros (organization_id, agent_id, channel_session_id)
            select v_org, a.id, v_sess from public.ai_agents a where a.organization_id = v_org limit 1;
        end if;
      end loop;
    end
    $seed$;
  `);
});

/**
 * ⚠️ LISTA FIXA — tabela tenant-aware nova que NÃO entrar aqui passa verde sem
 * RLS. Não existe varredura genérica do tipo "toda tabela com organization_id
 * tem relrowsecurity = true"; quem cria tabela nova acrescenta a linha aqui, no
 * MESMO commit da migration.
 *
 * E conferir o catálogo (`relrowsecurity`, `pg_policy` contendo o nome da
 * função) NÃO substitui este percurso: policy que diga
 * `organization_id in (select fn_user_org_ids()) or true` satisfaz as duas
 * checagens de catálogo e devolve a org inteira do vizinho. Medido — ver o
 * cabeçalho do caso de `contact_field_proposals` abaixo.
 */
export const TABLES = [
  "conversations",
  "messages",
  "contacts",
  "crm_leads",
  "org_memory_versions",
  "org_memory_entries",
  "skill_activations",
  "ai_routers",
  "ai_router_decisions",
  "knowledge_searches",
  // migration 0123 (spec 17 §4b) — guarda e-mail/telefone ditos na conversa.
  "contact_field_proposals",
  // migration 0142 — a escolha de camadas de segurança da organização. Entrou aqui
  // depois de uma auditoria medir que ela NÃO tinha prova comportamental nenhuma:
  // o teste de schema dela conecta como `postgres` (rolbypassrls = t), e com a policy
  // sabotada para `... or true` a suíte seguia 31/31 verde num banco em que o vizinho
  // lia e escrevia. É o modo de falha que o aviso acima descreve, encontrado vivo.
  "org_guardrail_layers",
  "push_subscriptions",
  // migration 0204 — o catálogo de produtos da loja. A leitura é org-scoped sem
  // gate de papel (o `agent` semeado aqui precisa ler para atender), e a ESCRITA
  // exige `manager` — esse segundo eixo é medido em
  // `tests/invariants/catalogo-so-gestor-muda-preco.test.ts`, não aqui.
  "catalog_products",
  // migration 0210 — as tarefas do CRM. A leitura é org-scoped sem gate de papel
  // (o `viewer` precisa ver o que o time combinou); a ESCRITA exige `agent`, e
  // esse segundo eixo NÃO é medido aqui — o usuário semeado é `agent`, então o
  // controle positivo passaria por acerto. Quem mede a escrita é a rota, em
  // `tests/unit/tarefas-rota-nao-tem-porta-dos-fundos.test.ts`.
  "crm_tasks",
  // 0227 — texto de sugestões: org + visibilidade da conversa por authenticated.
  "ai_reply_drafts",
  // migration 0349 — credenciais do trunk SIP por organizacao. Leitura e
  // qualquer membro da org (a tela de originar chamada precisa saber SE
  // existe trunk configurado); a ESCRITA exige admin (mesmo nivel de
  // ai_provider_credentials) e NAO e medida aqui.
  "voip_trunk_settings",
  // phone_numbers (SIP module, #677): numeros (DID) que recebem ligacao.
  // Leitura/escrita org-scoped (sem segundo eixo medido aqui -- ver a nota
  // de DIVIDA_RBAC_CONHECIDA em rbac-config-ia-canais.test.ts).
  "phone_numbers",
  // 0232/0235 — chamada de voz. Guarda `peer_phone` (telefone da outra ponta) e
  // `owner_user_id` (quem atendeu): vazar a linha entrega ao vizinho com quem a
  // organização falou, quando, por quanto tempo e por meio de quem. A policy
  // nasceu SEM o `for all` explícito, e o comportamento casava com o nome
  // `_all` por default do Postgres, não por declaração — a 0235 a reescreve e
  // este é o caso que mede a reescrita pelo desfecho.
  "voice_calls",
  // migration 0236 — o opt-in por organizacao da chamada de voz. Guarda quem
  // aceitou o risco do segundo aparelho vinculado: vazar entre organizacoes
  // diria a uma empresa quem, na outra, ligou a feature e quando.
  "org_voice_calls",
  // migration 0207 — as credenciais de IA da organização. A 0150 apagou a policy
  // de leitura por organização sem que nada acusasse, e a 0207 a restaurou; esta
  // linha é o que passa a acusar se ela sumir de novo (issue #545). A leitura é
  // org-scoped sem gate de papel, então o `agent` semeado serve de controle
  // positivo. O SELECT de `authenticated` é por COLUNA, sem as colunas cifradas:
  // a contagem abaixo usa só `organization_id` e mede o que um membro enxerga.
  "ai_provider_credentials",
  // migration 0281 — a conversa interna da equipe com a IA sobre um caso. `body`
  // é texto livre que descreve uma pessoa identificável do OUTRO tenant, e a
  // leitura é o único comando que a tabela concede a `authenticated` (a escrita
  // é do servidor). Ver a armadilha do seed, escrita ao lado da semente: o
  // controle positivo depende de a conversa semeada estar SEM dono.
  "agent_case_chat_messages",
  // migration 0291 — a passagem do atendimento para uma pessoa. `body` é a
  // narrativa que a IA escreveu sobre um cliente identificável do OUTRO tenant,
  // e `notes` guarda as palavras LITERAIS dele. Mesmo desenho da vizinha acima:
  // leitura é o único comando concedido a `authenticated`, a escrita é do
  // servidor, e a MESMA armadilha de seed vale aqui — o controle positivo só
  // passa porque a conversa semeada está sem dono e o default de
  // `visibility_mode` é `own_and_unassigned`. O eixo de visibilidade entre
  // atendentes da MESMA organização é medido em
  // `passagem-isolamento-e-visibilidade.test.ts`, com `visibility_mode = 'own'`.
  "passagens_de_atendimento",
  // migrations 0350-0357 — o módulo financeiro. As dez guardam o faturamento
  // da organização: quanto ela cobra, de quem recebeu, quem atendeu e quanto
  // cada pessoa levou de comissão. Vazar uma linha entrega ao vizinho o preço
  // praticado e a carteira de clientes — é o dado comercial mais sensível que
  // este produto grava, e o único dos dois lados (dinheiro E pessoa).
  //
  // A LEITURA das dez é org-scoped sem gate de papel, então o `agent` semeado
  // aqui é controle positivo legítimo. A ESCRITA tem um segundo eixo que NÃO é
  // medido nesta lista: `manager` no catálogo (0350/0357) e `agent` na comanda
  // (0351). Quem for medir a escrita precisa de um usuário `viewer`, que este
  // seed não tem.
  "financial_accounts",
  "payment_methods",
  "account_plans",
  "sales",
  "sale_items",
  "commission_rules",
  "commissions",
  "financial_entries",
  "loyalty_ledger",
  "recurring_entries",
  // migration 0372 — a conexão com um PostgreSQL de OUTRO sistema (recorte do
  // PR #1130, de @vgamkt). Vazar a linha entrega ao vizinho o host, a porta, o
  // banco e o USUÁRIO do sistema interno dele: metade de uma credencial, e o
  // mapa de por onde entrar. A senha em si não sai nem para o dono (as três
  // colunas cifradas só existem na tabela-base; a tela lê a view `_safe`).
  //
  // Cabe neste molde porque a policy de SELECT é org-scoped SEM gate de papel
  // — qualquer membro vê a lista, decisão do dono —, então o `agent` semeado
  // aqui é controle positivo legítimo. A ESCRITA tem um segundo eixo que este
  // seed NÃO mede: a policy `for all` exige `fn_role_at_least(org,'admin')`, e
  // provar isso pediria um usuário abaixo de admin escrevendo. Fica declarado
  // em vez de parecer coberto.
  "external_db_connections",
  // ⚠️ `webhook_lead_captures` (migration 0174) NÃO entra nesta lista, e a
  // ausência é deliberada: a policy dela exige `manager`, e o usuário semeado
  // aqui é `agent` — o controle positivo falharia por ACERTO, e a "correção"
  // natural seria afrouxar a policy para caber no molde. A prova dela vive em
  // `tests/invariants/historico-de-captacao-rls.test.ts`, que mede as duas
  // direções MAIS o gate de papel (o `viewer` que não lê o formulário).
  // migrations 0374/0375 — a campanha guarda o que foi DITO à pessoa
  // (`rendered_body`) e o endereço para onde foi. Entram aqui no MESMO commit
  // da migration, como a nota acima exige.
  "campaign_recipients",
  "campaign_suppressions",
  "campaigns",
  "campaign_templates",
  "campaign_channel_sessions",
  // migration 0904 — brief de anúncio por agente: desejo/dor, medo oculto e promessa
  // que o dono escreveu para um ad_id específico. A LEITURA é org-scoped sem gate de
  // papel (o `agent` semeado aqui é controle positivo legítimo); a ESCRITA exige
  // admin e NÃO é medida por este molde genérico.
  "ai_agent_ad_briefs",
  // migration 0962 — os números que o agente atende além do principal. Leitura
  // org-scoped sem gate de papel; escrita só pelo servidor (sem policy de escrita).
  "ai_agent_numeros",
  // migration 0928 — a área do cliente: o que a equipe lê.
  "area_servicos",
  "area_convites",
  "area_sessoes",
  "area_eventos",
  "area_assinaturas",
  "area_conteudos",
  "area_mensagens",
  // migration 0934 — as etapas que a pessoa marcou.
  "area_etapas_feitas",
  // migration 0941 — as simpatias e os pedidos "o templo faz por mim".
  "area_simpatias",
  "area_simpatias_pedidos",
  // migration 0942 — a sinastria vendida pelo quiz da página.
  "area_sinastrias",
  // migration 0943 — os quizzes de uma pessoa.
  "area_quiz_pedidos",
  // migration 0944 — o funil dos quizzes da página.
  "area_quiz_passos",
  "area_quiz_visitas",
  // migration 0955 — a entrada pelo plano de 7 dias vendida na página.
  "area_entradas",
  // migration 0976 — o calendário de posts.
  "publicacoes",
  "criativos",
  // migration 0997 — o raio-x do vídeo.
  "criativos_raio_x",
  // migration 1001 — os números dos posts orgânicos.
  "posts_numeros",
  // migration 1008 — a vigia de concorrentes.
  "concorrentes",
  "concorrente_anuncios",
  // migration 0983 — a memória do piloto de tráfego.
  "ads_linha_do_tempo",
  "ads_piloto_fichas",
  "ads_piloto_decisoes",
  // migration 0984 — o laboratório do piloto (diário de testes).
  "ads_piloto_testes",
] as const;

describe("RLS tenant isolation (fn_user_org_ids pattern)", () => {
  for (const table of TABLES) {
    it(`user of org A reads 0 rows of org B in ${table}`, () => {
      const crossTenant = countAs(
        USER_A,
        `select count(*) from public.${table} where organization_id = '${ORG_B}';`,
      );
      expect(crossTenant).toBe(0);
    });

    it(`user of org A still reads their own org rows in ${table} (positive control)`, () => {
      const ownRows = countAs(
        USER_A,
        `select count(*) from public.${table} where organization_id = '${ORG_A}';`,
      );
      expect(ownRows).toBeGreaterThanOrEqual(1);
    });
  }

  it("ai_reply_drafts: org B lê sua sugestão e não lê a de A (direção inversa)", () => {
    expect(countAs(USER_B,
      `select count(*) from public.ai_reply_drafts where organization_id = '${ORG_B}';`,
    )).toBeGreaterThanOrEqual(1);
    expect(countAs(USER_B,
      `select count(*) from public.ai_reply_drafts where organization_id = '${ORG_A}';`,
    )).toBe(0);
  });

  it("ai_reply_drafts: os dois tenants têm linhas antes de testar as cercas", () => {
    expect(Number(sql(
      `select count(distinct organization_id) from public.ai_reply_drafts where organization_id in ('${ORG_A}','${ORG_B}');`,
    ))).toBe(2);
  });

  it("superuser sees both orgs (seed sanity: cross-tenant rows really exist)", () => {
    const total = Number(
      sql(
        `select count(distinct organization_id) from public.contacts where organization_id in ('${ORG_A}','${ORG_B}');`,
      ),
    );
    expect(total).toBe(2);
  });
});
