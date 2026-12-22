// O anexo do chat do app (22/12/2026): aparece na hora com a prévia; se a subida cair, o balão fica com o arquivo e o
// "Tentar de novo" manda o MESMO arquivo — a foto escolhida nunca se perde por uma queda de internet.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChatDaArea, type TextosDoChat } from "./_chat";

const tc = new Proxy({}, { get: (_t, k) => String(k) }) as TextosDoChat;

/** XHR de mentira: cada envio cai ou responde conforme a fila `respostas`. */
const enviados: Blob[] = [];
let respostas: Array<"cai" | "ok"> = [];
class XhrFalso {
  status = 0;
  responseText = "";
  withCredentials = false;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  open() {}
  send(form: FormData) {
    enviados.push(form.get("arquivo") as Blob);
    const r = respostas.shift();
    setTimeout(() => {
      if (r === "cai") return this.onerror?.();
      this.status = 200;
      this.responseText = JSON.stringify({ data: { id: "m1", de: "voce", tipo: "imagem", texto: "", midia: "https://x/m1.jpg", quando: new Date().toISOString(), status: "enviada" } });
      this.onload?.();
    }, 0);
  }
}

beforeEach(() => {
  enviados.length = 0;
  vi.stubGlobal("XMLHttpRequest", XhrFalso);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { mensagens: [], digitando: false } }), { status: 200 })));
  URL.createObjectURL = vi.fn(() => "blob:previa");
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollTo = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

function abrir() {
  render(<ChatDaArea slug="mm" inicial={[]} podeEscrever guia={{ foto: null, nome: "Esmeralda" }} empresa="Meu Mistério" idioma="pt-BR" fuso="America/Sao_Paulo" tc={tc} />);
  const entrada = document.querySelector('input[type="file"][accept^="image"]') as HTMLInputElement;
  const foto = new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" });
  return { entrada, foto };
}

describe("anexo do chat", () => {
  it("caiu: o balão fica com a prévia e o 'tentar de novo' manda o mesmo arquivo", async () => {
    respostas = ["cai", "ok"];
    const { entrada, foto } = abrir();
    await act(async () => {
      fireEvent.change(entrada, { target: { files: [foto] } });
    });
    const tentar = await screen.findByTestId("area-chat-anexo-tentar");
    expect(screen.getByTestId("area-chat-anexo-saindo").querySelector("img")?.getAttribute("src")).toBe("blob:previa");
    await act(async () => {
      fireEvent.click(tentar);
    });
    await waitFor(() => expect(screen.queryByTestId("area-chat-anexo-saindo")).toBeNull());
    expect(enviados).toHaveLength(2);
    // O mesmo arquivo: nome, tamanho e bytes.
    const bytes = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];
    expect((enviados[1] as File).name).toBe("foto.jpg");
    expect(await bytes(enviados[1]!)).toEqual(await bytes(enviados[0]!));
    expect(await bytes(enviados[1]!)).toEqual([1, 2, 3]);
  });

  it("a conversa desce até o balão da foto, e de novo quando a prévia carrega", async () => {
    respostas = ["cai"];
    const altura = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    const { entrada, foto } = abrir();
    const lista = document.querySelector('div.overflow-y-auto[aria-live="polite"]') as HTMLElement;
    let topo = 0; // o jsdom não tem layout: o scrollTop é guardado aqui para medir quem o muda
    Object.defineProperty(lista, "scrollTop", { configurable: true, get: () => topo, set: (v: number) => { topo = v; } });
    await act(async () => {
      fireEvent.change(entrada, { target: { files: [foto] } });
    });
    await screen.findByTestId("area-chat-anexo-tentar");
    expect(lista.scrollTop).toBe(900);

    altura.mockReturnValue(1300);
    lista.scrollTop = 0;
    fireEvent.load(screen.getByTestId("area-chat-anexo-saindo").querySelector("img")!);
    expect(lista.scrollTop).toBe(1300);
    altura.mockRestore();
  });
});
