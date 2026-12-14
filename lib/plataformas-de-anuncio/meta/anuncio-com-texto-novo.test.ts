import { describe, expect, it } from "vitest";

import { comTextoNovo } from "./anuncio-com-texto-novo";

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
