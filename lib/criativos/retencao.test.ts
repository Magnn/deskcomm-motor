import { describe, expect, it } from "vitest";

import { lerCurvas, mediaDaConta, quedaContraAMedia, SEGUNDOS_DA_CURVA } from "./retencao";

const linha = (id: string, plays: number, curva: number[], spend = "10") => ({
  ad_id: id,
  ad_name: id,
  spend,
  video_play_actions: [{ action_type: "video_view", value: String(plays) }],
  video_play_curve_actions: [{ action_type: "video_view", value: [...curva, 5, 4, 3, 2, 1, 0] }],
});
const curva = (inicio: number[]) => [...inicio, ...Array(SEGUNDOS_DA_CURVA - inicio.length).fill(inicio.at(-1))];

describe("curva de retenção dos vídeos", () => {
  it("lê só vídeo (imagem vem sem curva), corta nos 16 segundos e ordena pelo gasto", () => {
    const c = lerCurvas([
      linha("barato", 500, curva([100, 70, 40]), "5"),
      { ad_id: "imagem", spend: "50" },
      linha("caro", 1000, curva([100, 75, 43]), "40"),
    ]);
    expect(c.map((x) => x.adId)).toEqual(["caro", "barato"]);
    expect(c[0]?.curva).toHaveLength(SEGUNDOS_DA_CURVA);
  });

  it("vídeo com pouco play aparece, mas não puxa a média", () => {
    const c = lerCurvas([linha("muito", 900, curva([100, 80, 40])), linha("pouco", 12, curva([100, 100, 100]))]);
    expect(c.find((x) => x.adId === "pouco")?.poucoDado).toBe(true);
    expect(mediaDaConta(c)?.[2]).toBe(40);
  });

  it("a média pesa pelos plays", () => {
    const c = lerCurvas([linha("a", 300, curva([100, 60, 30])), linha("b", 100, curva([100, 100, 70]))]);
    expect(mediaDaConta(c)?.[1]).toBe(70);
  });

  it("aponta o segundo em que o vídeo mais fica abaixo da média e ignora diferença pequena", () => {
    const media = curva([100, 75, 40, 30]);
    expect(quedaContraAMedia(curva([100, 74, 28, 22]), media)).toEqual({ segundo: 2, pontosAbaixo: 12 });
    expect(quedaContraAMedia(curva([100, 74, 39, 29]), media)).toBeNull();
  });

  it("sem vídeo com play suficiente não há média", () => {
    expect(mediaDaConta(lerCurvas([linha("pouco", 10, curva([100, 50]))]))).toBeNull();
  });
});
