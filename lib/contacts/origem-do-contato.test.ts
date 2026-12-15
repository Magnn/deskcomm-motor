import { describe, expect, it } from "vitest";

import { idadeEm, idDoAnuncio, origemDoContato } from "./origem-do-contato";

describe("origemDoContato", () => {
  it("clique no anúncio de WhatsApp vindo do Instagram, em vídeo: rede e formato, posição desconhecida", () => {
    const o = origemDoContato("meta_ads", {
      ad_id: "1202",
      ad_title: "Ele ainda pensa em você?",
      ad_raw: { source_url: "https://www.instagram.com/p/abc", media_type: "video", source_type: "ad" },
    });
    expect(o).toEqual({ canal: "anuncio", rede: "Instagram", posicao: null, formato: "video", titulo: "Ele ainda pensa em você?" });
  });

  it("anúncio pelo número de QR: a rede vem do sourceApp", () => {
    const o = origemDoContato("meta_ads", { ad_source_id: "x", ad_raw: { sourceApp: "facebook", mediaType: "IMAGE" } });
    expect(o).toMatchObject({ rede: "Facebook", formato: "imagem" });
  });

  it("link fb.me é Facebook", () => {
    expect(origemDoContato("meta_ads", { ad_raw: { source_url: "https://fb.me/8gacGaplg" } }).rede).toBe("Facebook");
  });

  it("lead do site com utm_placement: rede e posição exatas", () => {
    expect(origemDoContato("site", { origem: "site", utm_source: "ig", utm_placement: "Instagram_Stories" })).toMatchObject({
      canal: "site",
      rede: "Instagram",
      posicao: "Stories",
    });
    expect(origemDoContato("site", { origem: "site", utm_placement: "Facebook_Mobile_Feed" })).toMatchObject({ rede: "Facebook", posicao: "Feed" });
  });

  it("lead do site sem placement: só a rede pelo utm_source", () => {
    expect(origemDoContato("site", { origem: "site", utm_source: "fb" })).toMatchObject({ canal: "site", rede: "Facebook", posicao: null });
  });

  it("quiz, WhatsApp direto e sem nada", () => {
    expect(origemDoContato("site", { origem: "quiz" }).canal).toBe("quiz");
    expect(origemDoContato("whatsapp", {}).canal).toBe("whatsapp");
    expect(origemDoContato("estranho", null)).toMatchObject({ canal: "outro", rede: null });
  });
});

describe("idDoAnuncio", () => {
  it("prefere o id do clique e cai no utm_term numérico do site", () => {
    expect(idDoAnuncio({ ad_id: "111", utm_term: "222222" })).toBe("111");
    expect(idDoAnuncio({ utm_term: "120254354742850422" })).toBe("120254354742850422");
    expect(idDoAnuncio({ utm_term: "amor" })).toBeNull();
  });
});

describe("idadeEm", () => {
  const agora = new Date(2026, 11, 15);
  it("conta o aniversário deste ano", () => {
    expect(idadeEm("1980-12-15", agora)).toBe(46);
    expect(idadeEm("1980-12-16", agora)).toBe(45);
  });
  it("sem data ou data impossível não inventa", () => {
    expect(idadeEm(null, agora)).toBeNull();
    expect(idadeEm("1800-01-01", agora)).toBeNull();
  });
});
