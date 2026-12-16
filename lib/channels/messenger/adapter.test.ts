import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("./paginas", () => ({ credencialDoCanal: vi.fn() }));

import { messengerAdapter } from "./adapter";
import { externalIdDoMessenger } from "./parser";
import { credencialDoCanal } from "./paginas";

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

const envelope = {
  organizationId: "org-1",
  sessionRef: "pagina-1",
  to: "provider-thread",
  providerConversationId: "psid-1",
};

describe("messengerAdapter.send", () => {
  const buscar = vi.fn();
  beforeEach(() => {
    vi.mocked(credencialDoCanal).mockResolvedValue({ token: "token-da-pagina", enviaPela: "pagina-1", instagram: false });
    buscar.mockReset();
    vi.stubGlobal("fetch", buscar);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("texto sai para o PSID da thread e volta com o id que o eco vai trazer", async () => {
    buscar.mockResolvedValue(resposta({ message_id: "m_1" }));
    const r = await messengerAdapter.send({ ...envelope, kind: "text", body: "olá" });
    expect(r.externalId).toBe(externalIdDoMessenger("pagina-1", "m_1"));
    expect(JSON.parse(String((buscar.mock.calls[0] as [string, RequestInit])[1].body)).recipient).toEqual({ id: "psid-1" });
  });

  it("Instagram da página: sai pela PÁGINA ligada, e o id gravado é o da CONTA (o que o eco traz)", async () => {
    vi.mocked(credencialDoCanal).mockResolvedValue({ token: "token-da-pagina", enviaPela: "pagina-1", instagram: true });
    buscar.mockResolvedValue(resposta({ message_id: "m_ig" }));
    const r = await messengerAdapter.send({ ...envelope, sessionRef: "conta-ig-1", providerConversationId: "igsid-1", kind: "text", body: "oi" });
    const [url, init] = buscar.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/pagina-1\/messages$/);
    expect(JSON.parse(String(init.body)).recipient).toEqual({ id: "igsid-1" });
    expect(r.externalId).toBe(externalIdDoMessenger("conta-ig-1", "m_ig"));
    expect(vi.mocked(credencialDoCanal)).toHaveBeenCalledWith(expect.anything(), { organizationId: "org-1", ref: "conta-ig-1" });
  });

  it("sem thread não há a quem responder", async () => {
    await expect(messengerAdapter.send({ ...envelope, providerConversationId: null, kind: "text", body: "x" })).rejects.toThrow(/Aguarde uma mensagem/);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("anexo com legenda sai em duas mensagens; o id devolvido é o do anexo", async () => {
    buscar.mockResolvedValueOnce(resposta({ message_id: "m_anexo" })).mockResolvedValueOnce(resposta({ message_id: "m_legenda" }));
    const r = await messengerAdapter.send({
      ...envelope,
      kind: "document",
      media: { url: "https://x/a.pdf", mime: "application/pdf", caption: "Seu guia" },
    });
    expect(r.externalId).toBe(externalIdDoMessenger("pagina-1", "m_anexo"));
    const corpos = buscar.mock.calls.map((c) => JSON.parse(String((c as [string, RequestInit])[1].body)));
    expect(corpos[0].message.attachment.type).toBe("file");
    expect(corpos[1].message).toEqual({ text: "Seu guia" });
  });

  it("fora da janela de 24h, a recusa da Meta vira a frase de quem atende", async () => {
    buscar.mockResolvedValue(resposta({ error: { message: "(#10) This message is sent outside of allowed window.", code: 10 } }, 400));
    await expect(messengerAdapter.send({ ...envelope, kind: "text", body: "x" })).rejects.toThrow(/24h/);
  });

  it("HUMAN AGENT: passou de 24h e quem escreve é uma pessoa — tenta de novo com a etiqueta", async () => {
    buscar
      .mockResolvedValueOnce(resposta({ error: { message: "(#10) This message is sent outside of allowed window.", code: 10 } }, 400))
      .mockResolvedValueOnce(resposta({ message_id: "m_humano" }));
    const r = await messengerAdapter.send({ ...envelope, kind: "text", body: "oi, sou a Ana", enviadoPorPessoa: true });
    expect(r.externalId).toBe(externalIdDoMessenger("pagina-1", "m_humano"));
    const corpos = buscar.mock.calls.map((c) => JSON.parse(String((c as [string, RequestInit])[1].body)));
    expect(corpos[0].messaging_type).toBe("RESPONSE");
    expect(corpos[1]).toMatchObject({ messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" });
  });

  it("HUMAN AGENT nunca para a IA: fora da janela, a mensagem dela é recusada sem a etiqueta", async () => {
    buscar.mockResolvedValue(resposta({ error: { message: "(#10) This message is sent outside of allowed window.", code: 10 } }, 400));
    await expect(messengerAdapter.send({ ...envelope, kind: "text", body: "x" })).rejects.toThrow(/24h/);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it("HUMAN AGENT recusado também (passou de 7 dias): a frase diz 7 dias", async () => {
    buscar.mockImplementation(async () => resposta({ error: { message: "(#10) This message is sent outside of allowed window.", code: 10 } }, 400));
    await expect(messengerAdapter.send({ ...envelope, kind: "text", body: "x", enviadoPorPessoa: true })).rejects.toThrow(/7 dias/);
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it("HUMAN AGENT sem a permissão liberada: a frase diz isso, não 7 dias", async () => {
    buscar
      .mockResolvedValueOnce(resposta({ error: { message: "(#10) This message is sent outside of allowed window.", code: 10 } }, 400))
      .mockResolvedValueOnce(resposta({ error: { message: "(#10) The HUMAN_AGENT tag requires the Human Agent permission.", code: 10 } }, 400));
    await expect(messengerAdapter.send({ ...envelope, kind: "text", body: "x", enviadoPorPessoa: true })).rejects.toThrow(/ainda não foi liberada/);
  });

  it("tipo sem equivalente no Messenger é recusado antes de chamar a Meta", async () => {
    await expect(messengerAdapter.send({ ...envelope, kind: "location", body: "x" })).rejects.toThrow(/não é suportado/);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("sem token da página, pede para reconectar", async () => {
    vi.mocked(credencialDoCanal).mockResolvedValue(null);
    await expect(messengerAdapter.send({ ...envelope, kind: "text", body: "x" })).rejects.toThrow(/Reconecte/);
  });

  it("confere a origem ANTES de transportar", async () => {
    const beforeSend = vi.fn().mockRejectedValue(new Error("superado"));
    await expect(messengerAdapter.send({ ...envelope, kind: "text", body: "x", beforeSend })).rejects.toThrow("superado");
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe("messengerAdapter.signalTyping", () => {
  it("sem a thread, sai calado (o indicador é decoração)", async () => {
    const buscar = vi.fn();
    vi.stubGlobal("fetch", buscar);
    await messengerAdapter.signalTyping?.({ organizationId: "org-1", sessionRef: "pagina-1", recipient: "provider-thread", providerConversationId: null });
    expect(buscar).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
