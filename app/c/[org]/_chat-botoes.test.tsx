// O chat do app com o que o WhatsApp tem (22/12/2026): a chave Pix sozinha vira o cartão com "Copiar chave", e os
// botões de resposta da última mensagem aparecem para tocar — tocar manda o título como a resposta dela.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MensagemDoChat } from "@/lib/area-do-cliente/chat";

import { ChatDaArea, type TextosDoChat } from "./_chat";

const tc = new Proxy({}, { get: (_t, k) => String(k) }) as TextosDoChat;

const msg = (p: Partial<MensagemDoChat> & { id: string }): MensagemDoChat => ({
  de: "empresa",
  tipo: "texto",
  texto: "",
  pix: null,
  pixEhChave: false,
  botoes: null,
  midia: null,
  transcricao: null,
  quando: "2026-12-22T13:00:00Z",
  status: "entregue",
  noApp: true,
  peloApp: true,
  ...p,
});

const conversa = [
  msg({ id: "1", tipo: "pix", pix: "62917956000100", pixEhChave: true }),
  msg({ id: "2", texto: "Prefere no Pix ou no cartão?", botoes: ["Pix", "Cartão"], quando: "2026-12-22T13:00:05Z" }),
];
const posts: string[] = [];

beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push(String(init.body));
        return new Response(JSON.stringify({ data: msg({ id: "3", de: "voce", texto: "Pix", quando: "2026-12-22T13:01:00Z" }) }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { mensagens: conversa, digitando: false } }), { status: 200 });
    }),
  );
  Element.prototype.scrollTo = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("chat do app com o que o WhatsApp tem", () => {
  it("a chave sozinha vira o cartão de copiar a chave, e tocar no botão responde com o título", async () => {
    render(<ChatDaArea slug="mm" inicial={conversa} podeEscrever guia={{ foto: null, nome: "Esmeralda" }} empresa="Meu Mistério" idioma="pt-BR" fuso="America/Sao_Paulo" tc={tc} />);
    expect(screen.getByTestId("area-chat-copiar-pix").textContent).toContain("copiarChave");
    const botoes = screen.getByTestId("area-chat-botoes");
    expect([...botoes.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Pix", "Cartão"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pix" }));
    });
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0]!)).toMatchObject({ texto: "Pix" });
    // A resposta dela é a última agora: os botões somem, como no WhatsApp.
    expect(screen.queryByTestId("area-chat-botoes")).toBeNull();
  });

  it("aceita o comprovante em PDF no botão de anexo", () => {
    render(<ChatDaArea slug="mm" inicial={[]} podeEscrever guia={{ foto: null, nome: "Esmeralda" }} empresa="Meu Mistério" idioma="pt-BR" fuso="America/Sao_Paulo" tc={tc} />);
    expect((document.querySelector('input[type="file"]') as HTMLInputElement).accept).toContain("application/pdf");
  });
});
