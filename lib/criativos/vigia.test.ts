// A vigia de concorrentes (01/01/2027): quem está na hora de ser olhado, e quantos dias no ar foram de fato confirmados.
import { describe, expect, it } from "vitest";

import { dataDeInicio } from "./concorrente";
import { diasNoAr, esperaResposta, horaDeOlhar, linkDaMarca, marcaSchema, paginaDoLink } from "./vigia";

const SEGUNDA = new Date("2027-01-11T12:33:00Z");
const TARDE_DA_SEGUNDA_ANTERIOR = "2027-01-04T20:00:00Z";
const QUINTA = "2027-01-07T12:00:00Z";

describe("a hora de olhar", () => {
  it("quem olhou na tarde da segunda passada é lembrado nesta segunda de manhã", () => {
    expect(horaDeOlhar({ olhado_em: TARDE_DA_SEGUNDA_ANTERIOR, anuncios: [] }, SEGUNDA)).toBe(true);
  });
  it("quem olhou na quinta não é", () => {
    expect(horaDeOlhar({ olhado_em: QUINTA, anuncios: [] }, SEGUNDA)).toBe(false);
  });
  it("marca nunca olhada está na hora", () => {
    expect(horaDeOlhar({ olhado_em: null, anuncios: [] }, SEGUNDA)).toBe(true);
  });
  it("responder um anúncio não esconde o outro que ficou sem resposta; o que saiu não cobra mais", () => {
    const velho = { visto_em: TARDE_DA_SEGUNDA_ANTERIOR, saiu_em: null };
    expect(horaDeOlhar({ olhado_em: QUINTA, anuncios: [velho] }, SEGUNDA)).toBe(true);
    expect(horaDeOlhar({ olhado_em: QUINTA, anuncios: [{ ...velho, saiu_em: QUINTA }] }, SEGUNDA)).toBe(false);
    expect(esperaResposta({ visto_em: QUINTA, saiu_em: null }, SEGUNDA)).toBe(false);
  });
});

describe("os dias no ar", () => {
  it("contam até a última vez que alguém viu, não até hoje", () => {
    expect(diasNoAr({ no_ar_desde: "2026-12-01", visto_em: "2026-12-31T10:00:00Z" })).toBe(30);
  });
  it("visto às 22h conta o dia de quem olha, e não o de Londres", () => {
    expect(diasNoAr({ no_ar_desde: "2026-12-20", visto_em: new Date(2027, 0, 1, 22).toISOString() })).toBe(12);
  });
  it("sem a data de início não há número inventado", () => {
    expect(diasNoAr({ no_ar_desde: null, visto_em: QUINTA })).toBeNull();
  });
  it("a data lida do print precisa existir e não estar no futuro", () => {
    expect(dataDeInicio("2026-12-01", SEGUNDA)).toBe("2026-12-01");
    for (const v of ["2026-02-31", "2027-02-01", "1 de dez", ""]) expect(dataDeInicio(v, SEGUNDA)).toBeNull();
  });
});

describe("o link da marca", () => {
  const LINK = "https://www.facebook.com/ads/library/?active_status=active&view_all_page_id=123456789";
  it("guarda só o número da página, e só de link do Facebook", () => {
    expect(paginaDoLink(LINK)).toBe("123456789");
    expect(paginaDoLink("https://facebook.com.exemplo.test/ads/library/?view_all_page_id=123456789")).toBeNull();
    expect(paginaDoLink("javascript:alert(1)")).toBeNull();
  });
  it("link que não é da marca é recusado com explicação, e vazio vale", () => {
    expect(marcaSchema.safeParse({ nome: "Marca", link: "https://www.facebook.com/marca" }).success).toBe(false);
    expect(marcaSchema.safeParse({ nome: "Marca" }).success).toBe(true);
    expect(marcaSchema.safeParse({ nome: "  " }).success).toBe(false);
  });
  it("com a página abre a página; sem ela, procura pelo nome", () => {
    expect(linkDaMarca({ nome: "Marca", pagina_id: "123456789" })).toContain("view_all_page_id=123456789");
    expect(new URL(linkDaMarca({ nome: "Flor & Lua", pagina_id: null })).searchParams.get("q")).toBe("Flor & Lua");
  });
});
