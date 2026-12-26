import { describe, expect, it } from "vitest";

import type { NumerosDoPost } from "@/lib/channels/messenger/numeros";

import { frasesDaLicao, licaoDosPosts, type PostMedido } from "./licao";

const agora = new Date("2026-12-25T12:00:00Z");
const FUSO = "America/Sao_Paulo";
const n = (views: number | null, x: Partial<NumerosDoPost> = {}): NumerosDoPost => ({
  views, alcance: views, curtidas: 1, comentarios: 0, salvos: 0, compartilhamentos: 0, segundos_assistidos: null, ...x,
});
let i = 0;
const post = (dias: number, numeros: NumerosDoPost, x: Partial<PostMedido> = {}): PostMedido => ({
  id: `p${++i}`, conta_ref: "c", tipo: "reels", legenda: "oi", link: null, publicado_em: new Date(agora.getTime() - dias * 86_400_000).toISOString(), numeros, numeros_7d: null, ...x,
});

describe("a lição dos posts", () => {
  it("sem visualização em nenhum post: só pede para reconectar se a Meta recusou por permissão", () => {
    expect(licaoDosPosts([post(10, n(null, { sem_permissao: true })), post(20, n(null))], agora, FUSO)).toEqual({ situacao: "sem_permissao" });
    expect(licaoDosPosts([post(10, n(null)), post(20, n(null))], agora, FUSO)).toEqual({ situacao: "sem_numeros" });
  });

  it("post com menos de 7 dias não conta, e abaixo de 6 não conclui", () => {
    const posts = [...Array.from({ length: 5 }, () => post(10, n(100))), post(2, n(9000)), post(1, n(9000))];
    expect(licaoDosPosts(posts, agora, FUSO)).toEqual({ situacao: "poucos_posts", medidos: 5, faltam: 1 });
    expect(licaoDosPosts([], agora, FUSO)).toMatchObject({ situacao: "poucos_posts", faltam: 6 });
  });

  it("compara pela mediana: um post que estourou não faz o grupo dele vencer", () => {
    const posts = [post(10, n(100)), post(11, n(100)), post(12, n(100_000)), ...[13, 14, 15].map((d) => post(d, n(110), { tipo: "feed" }))];
    const l = licaoDosPosts(posts, agora, FUSO);
    expect(l.situacao === "pronta" && l.indicios).toEqual([]);
  });

  it("diz qual formato foi melhor, e quantas vezes", () => {
    const l = licaoDosPosts([...[10, 11, 12].map((d) => post(d, n(300))), ...[13, 14, 15].map((d) => post(d, n(100), { tipo: "feed" }))], agora, FUSO);
    expect(l).toMatchObject({ situacao: "pronta", medidos: 6, medianaDeViews: 200, indicios: [{ melhor: "reels", pior: "feed", vezes: 3, posts: 6 }] });
    expect(frasesDaLicao(l)).toEqual(["Reels teve 3x mais visualizações que foto ou carrossel (6 posts)"]);
  });

  it("grupo com menos de 3 posts não vira indício", () => {
    const l = licaoDosPosts([...[10, 11, 12, 13].map((d) => post(d, n(100))), ...[14, 15].map((d) => post(d, n(900), { tipo: "feed" }))], agora, FUSO);
    expect(l.situacao === "pronta" && l.indicios).toEqual([]);
  });

  it("vale a foto dos 7 dias, não o acumulado do post antigo", () => {
    const antigos = [60, 61, 62].map((d) => post(d, n(5000), { numeros_7d: n(100) }));
    const l = licaoDosPosts([...antigos, ...[8, 9, 10].map((d) => post(d, n(100), { tipo: "feed" }))], agora, FUSO);
    expect(l).toMatchObject({ situacao: "pronta", medianaDeViews: 100, indicios: [] });
  });

  it("o mais guardado é por 100 visualizações", () => {
    const pequeno = post(10, n(100, { salvos: 10, compartilhamentos: 5 }));
    const l = licaoDosPosts([pequeno, ...[11, 12, 13, 14, 15].map((d) => post(d, n(1000, { salvos: 20 })))], agora, FUSO);
    expect(l.situacao === "pronta" && l.destaques.find((d) => d.motivo === "mais_guardado")).toEqual({ motivo: "mais_guardado", post: pequeno.id, valor: 15 });
  });
});
