import { afterEach, describe, expect, it, vi } from "vitest";

import { comTextoNovo, conjuntosDaConta, subirPausado } from "./anuncio-com-texto-novo";

const t = { texto: "Texto novo", titulo: "Título novo", descricao: "Desc" };
const cta = { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } };

describe("comTextoNovo — mesma mídia e botão, só o texto muda", () => {
  it("imagem (link_data): troca mensagem, título e descrição; mantém hash e botão; tira o endereço temporário", () => {
    const spec = { page_id: "1", link_data: { link: "https://api.whatsapp.com/send", message: "velho", name: "velho", image_hash: "h", image_url: "x", call_to_action: cta } };
    expect(comTextoNovo(spec, t)).toEqual({
      page_id: "1",
      link_data: { link: "https://api.whatsapp.com/send", message: "Texto novo", name: "Título novo", description: "Desc", image_hash: "h", call_to_action: cta },
    });
  });
  it("vídeo (video_data): troca mensagem, título e descrição; mantém vídeo, capa pelo hash e botão", () => {
    const spec = { page_id: "1", video_data: { video_id: "v", title: "velho", message: "velho", image_hash: "h", image_url: "x", call_to_action: cta } };
    expect(comTextoNovo(spec, t)).toEqual({
      page_id: "1",
      video_data: { video_id: "v", title: "Título novo", message: "Texto novo", link_description: "Desc", image_hash: "h", call_to_action: cta },
    });
  });
  it("formato que não é copiável devolve null", () => {
    expect(comTextoNovo({ page_id: "1" }, t)).toBeNull();
    expect(comTextoNovo(null, t)).toBeNull();
  });
});

describe("onde a variação sobe (18/12/2026)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const respostas = (fila: unknown[]) => {
    const chamadas: Array<{ url: string; corpo: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify(fila.shift()), { status: 200 });
    }));
    return chamadas;
  };

  it("⭐ com `conjunto`, o anúncio nasce no conjunto de TESTE, não no do campeão", async () => {
    const chamadas = respostas([
      { account_id: "1", adset_id: "ESCALA", creative: { object_story_spec: { page_id: "p", video_data: { video_id: "v", call_to_action: cta } } } },
      { id: "cr" },
      { id: "ad" },
    ]);
    expect(await subirPausado("tk", { anuncioBase: "123", nome: "CR-1", texto: t, conjunto: "TESTE" })).toBe("ad");
    expect(chamadas[2]!.corpo).toMatchObject({ adset_id: "TESTE", status: "PAUSED" });
    const sem = respostas([{ account_id: "1", adset_id: "ESCALA", creative: { object_story_spec: { page_id: "p", video_data: { video_id: "v" } } } }, { id: "cr" }, { id: "ad" }]);
    await subirPausado("tk", { anuncioBase: "123", nome: "CR-1", texto: t });
    expect(sem[2]!.corpo).toMatchObject({ adset_id: "ESCALA" });
  });

  it("os conjuntos de TESTE vêm primeiro", async () => {
    respostas([{ data: [
      { id: "1", name: "ESCALA | ZAP 5617", effective_status: "PAUSED", campaign: { name: "ESCALA | CIGANA" } },
      { id: "2", name: "TESTE | ZAP 7336", effective_status: "PAUSED", campaign: { name: "TESTE | CIGANA" } },
    ] }]);
    expect((await conjuntosDaConta("tk", "470")).map((c) => c.id)).toEqual(["2", "1"]);
  });
});
