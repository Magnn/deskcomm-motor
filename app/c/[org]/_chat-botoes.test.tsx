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

describe("chat aberto pelo anúncio (sem sessão ainda)", () => {
  it("a primeira mensagem vai para a rota que cria a ficha, com o clique; depois, o chat de sempre", async () => {
    const chamadas: Array<{ url: string; corpo: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          chamadas.push({ url, corpo: JSON.parse(String(init.body)) });
          return new Response(JSON.stringify({ data: msg({ id: `v${chamadas.length}`, de: "voce", texto: "x" }) }), {
            status: 201,
            headers: { "x-area-sessao": "1" },
          });
        }
        chamadas.push({ url, corpo: null });
        return new Response(JSON.stringify({ data: { mensagens: [], digitando: false } }), { status: 200 });
      }),
    );
    render(
      <ChatDaArea
        slug="mm"
        inicial={[]}
        podeEscrever
        guia={{ foto: null, nome: "Esmeralda" }}
        empresa="Meu Mistério"
        idioma="pt-BR"
        fuso="America/Sao_Paulo"
        tc={tc}
        peloAnuncio={{ clique: { fbclid: "IwAR1abcdefgh" }, frase: "Quero minha leitura" }}
      />,
    );
    // Sem sessão: nada de buscar o chat (daria 401), sem foto, sem voltar, e o texto do anúncio já está no campo.
    expect(chamadas.filter((c) => c.corpo === null)).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "mandarFoto" })).toBeNull();
    expect(screen.queryByTestId("area-chat-voltar")).toBeNull();
    expect((screen.getByTestId("area-chat-texto") as HTMLTextAreaElement).value).toBe("Quero minha leitura");
    await act(async () => {
      fireEvent.click(screen.getByTestId("area-chat-enviar"));
    });
    expect(chamadas[0]).toEqual({ url: "/api/v1/area/publica/mm/conversa", corpo: { texto: "Quero minha leitura", clique: { fbclid: "IwAR1abcdefgh" } } });
    // Com a sessão criada, a segunda vai pelo chat de sempre e a foto volta.
    expect(screen.getByRole("button", { name: "mandarFoto" })).toBeTruthy();
    fireEvent.change(screen.getByTestId("area-chat-texto"), { target: { value: "e agora?" } });
    await act(async () => {
      fireEvent.click(screen.getByTestId("area-chat-enviar"));
    });
    expect(chamadas.filter((c) => c.corpo !== null).map((c) => c.url)).toEqual(["/api/v1/area/publica/mm/conversa", "/api/v1/area/publica/mm/chat"]);
  });
});

describe("pixel na página do anúncio", () => {
  it("PageView ao abrir; na primeira mensagem, Lead com o MESMO id que vai ao servidor", async () => {
    const corpos: Array<Record<string, unknown>> = [];
    const fbq = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") corpos.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ data: msg({ id: "v1", de: "voce", texto: "oi" }) }), { status: 201, headers: { "x-area-sessao": "1" } });
      }),
    );
    render(
      <ChatDaArea slug="mm" inicial={[]} podeEscrever guia={{ foto: null, nome: "Esmeralda" }} empresa="Meu Mistério" idioma="pt-BR" fuso="America/Sao_Paulo" tc={tc}
        peloAnuncio={{ clique: {}, frase: "oi", pixel: "965000000000000" }} />,
    );
    const script = [...document.head.querySelectorAll("script")].find((s) => s.textContent?.includes("fbevents.js"));
    expect(script?.textContent).toContain("fbq('init','965000000000000');fbq('track','PageView')");
    (window as unknown as { fbq: typeof fbq }).fbq = fbq;
    await act(async () => {
      fireEvent.click(screen.getByTestId("area-chat-enviar"));
    });
    const id = corpos[0]?.evento as string;
    expect(id).toMatch(/^ap-[\w-]{8,}$/);
    expect(fbq).toHaveBeenCalledWith("track", "Lead", {}, { eventID: id });
  });
});
