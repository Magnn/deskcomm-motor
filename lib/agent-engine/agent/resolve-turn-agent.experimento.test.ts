import { describe, expect, it, vi } from 'vitest';

vi.mock('../flywheel/experimento', () => ({ versaoDoExperimento: vi.fn(async () => 'v-desafiante') }));
vi.mock('./agent-config', async (orig) => ({
  ...(await orig<typeof import('./agent-config')>()),
  loadAgentVersionConfig: vi.fn(async () => ({ agentId: 'agent-1', versionId: 'v-desafiante', systemPrompt: 'novo' })),
}));

import { resolveConversationTurn } from './resolve-turn-agent';

/**
 * 02/12/2026: o braço desafiante do teste A/B trocava o `versionId` do turno, e a trava de operação
 * (`assertAgentOperation`, que compara com a versão PUBLICADA) matava todo turno dele com `agent_version_replaced`
 * — o contato ficava sem resposta. O desafiante carrega a publicada para a trava conferir.
 */
describe('braço desafiante do teste A/B', () => {
  it('roda a versão desafiante e leva junto a publicada, que é o que a trava de operação confere', async () => {
    const db = {
      query: vi.fn(async (sql: string) =>
        sql.includes('from conversations') ? { rows: [{ active_ai_agent_id: 'agent-1', active_intent: null }] } : { rows: [] },
      ),
    };
    const out = await resolveConversationTurn(
      db as never,
      {} as never,
      { tenantId: 'org-1', leadId: 'contato-1', jobId: 'j', conversationId: 'c', channelSessionId: 's', inbound: false },
      {
        log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
        loadActiveRouter: vi.fn(async () => null),
        loadPublishedAgentConfigById: vi.fn(async () => ({ agentId: 'agent-1', versionId: 'v-publicada' })),
        loadPublishedAgentConfig: vi.fn(async () => ({ agentId: 'agent-1', versionId: 'v-publicada' })),
        classifyIntent: vi.fn(),
        agenteDoFluxo: vi.fn(async () => null),
        agenteDaCampanha: vi.fn(async () => null),
      } as never,
    );
    expect(out.config?.versionId).toBe('v-desafiante');
    expect(out.config?.publishedVersionId).toBe('v-publicada');
  });
});
