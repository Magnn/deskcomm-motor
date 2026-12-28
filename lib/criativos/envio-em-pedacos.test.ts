import { describe, expect, it } from "vitest";

import { EnvioParado, enviarEmPedacos, segundosQueFaltam, TAMANHO_DO_PEDACO, type Transporte } from "./envio-em-pedacos";

/** Produtor de mentira: guarda quanto chegou; `cair` derruba os pedidos de números escolhidos. */
function produtor(total: number, cair: Set<number> = new Set()) {
  let tem = 0;
  let pedido = 0;
  const inicios: number[] = [];
  const t: Transporte = {
    async mandar(_e, pedaco, inicio) {
      pedido += 1;
      inicios.push(inicio);
      // Como no produtor de verdade: o pedaço cortado no meio é aparado, então o que conta é o que já tinha.
      if (cair.has(pedido)) throw new Error("rede");
      if (inicio !== tem) return { status: 409, corpo: { recebidos: tem } };
      tem += pedaco.size;
      return tem >= total ? { status: 201, corpo: { pronto: true } } : { status: 200, corpo: { recebidos: tem } };
    },
    async perguntar() {
      return { status: 200, corpo: { recebidos: tem } };
    },
  };
  return { t, inicios, tem: () => tem };
}

const arquivo = (bytes: number) => new Blob([new Uint8Array(bytes)]);

describe("envio em pedaços", () => {
  it("manda em pedaços seguidos até fechar", async () => {
    const total = TAMANHO_DO_PEDACO * 2 + 10;
    const p = produtor(total);
    await enviarEmPedacos("u", arquivo(total), p.t, () => {}, { pausaMs: 0 });
    expect(p.inicios).toEqual([0, TAMANHO_DO_PEDACO, TAMANHO_DO_PEDACO * 2]);
  });

  it("caiu no meio: pergunta onde parou e segue dali, sem recomeçar do zero", async () => {
    const total = TAMANHO_DO_PEDACO * 3;
    const p = produtor(total, new Set([2]));
    await enviarEmPedacos("u", arquivo(total), p.t, () => {}, { pausaMs: 0 });
    expect(p.inicios).toEqual([0, TAMANHO_DO_PEDACO, TAMANHO_DO_PEDACO, TAMANHO_DO_PEDACO * 2]);
    expect(p.tem()).toBe(total);
  });

  it("muitas quedas seguidas: para, dizendo quanto já chegou, e dá para continuar", async () => {
    const total = TAMANHO_DO_PEDACO * 2;
    const p = produtor(total, new Set([2, 3, 4]));
    const erro = await enviarEmPedacos("u", arquivo(total), p.t, () => {}, { pausaMs: 0, tentativas: 3 }).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(EnvioParado);
    expect((erro as EnvioParado).retomavel).toBe(true);
    const desde = (erro as EnvioParado).recebidos;
    expect(desde).toBeGreaterThan(0);
    await enviarEmPedacos("u", arquivo(total), p.t, () => {}, { pausaMs: 0, desde });
    expect(p.tem()).toBe(total);
  });

  it("envio vencido não fica tentando", async () => {
    const t: Transporte = {
      mandar: async () => ({ status: 410, corpo: { erro: "venceu" } }),
      perguntar: async () => ({ status: 410, corpo: {} }),
    };
    const erro = await enviarEmPedacos("u", arquivo(10), t, () => {}, { pausaMs: 0 }).catch((e: unknown) => e);
    expect((erro as EnvioParado).retomavel).toBe(false);
  });

  it("tempo que falta pela média do trecho", () => {
    expect(segundosQueFaltam(50, 100, 0, 10_000)).toBe(10);
    expect(segundosQueFaltam(10, 100, 10, 10_000)).toBeNull();
    expect(segundosQueFaltam(20, 100, 0, 500)).toBeNull();
  });
});
