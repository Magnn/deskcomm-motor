import { describe, expect, it, vi } from "vitest";

import { publishAgentVersion } from "./publish";

vi.mock("@/lib/ai/runtime/agent", () => ({ chaveDePlataforma: () => true }));

const linha = { agent_id: "a", version_id: "v2", previous_version_id: "v1", published_at: "2026-12-04T00:00:00Z" };
function admin(erro: string | null = null) {
  const rpc = vi.fn(async () => (erro ? { data: null, error: { message: erro } } : { data: [linha], error: null }));
  const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => ({ data: { provider: "deepseek", credential_id: "c" }, error: null }) };
  return { rpc, from: () => consulta } as never as { rpc: typeof rpc; from: () => unknown };
}

describe("publicar só se a versão no ar é a esperada (04/12)", () => {
  it("com a versão esperada, chama a função que confere e trava", async () => {
    const db = admin();
    const r = await publishAgentVersion(db as never, { orgId: "o", agentId: "a", versionId: "v2", expectedPublishedVersionId: "v1" });
    expect(r.ok).toBe(true);
    expect(db.rpc).toHaveBeenCalledWith("fn_publish_ai_agent_version_se_no_ar", expect.objectContaining({ p_expected_published_version_id: "v1", p_version_id: "v2" }));
  });

  it("outra versão entrou no meio: devolve o código para a tela explicar", async () => {
    const r = await publishAgentVersion(admin("published_version_changed") as never, { orgId: "o", agentId: "a", versionId: "v2", expectedPublishedVersionId: "v1" });
    expect(r).toEqual({ ok: false, code: "published_version_changed", message: "published_version_changed" });
  });

  it("sem a versão esperada, segue o caminho de sempre", async () => {
    const db = admin();
    await publishAgentVersion(db as never, { orgId: "o", agentId: "a", versionId: "v2" });
    expect(db.rpc).toHaveBeenCalledWith("fn_publish_ai_agent_version", expect.anything());
  });
});
