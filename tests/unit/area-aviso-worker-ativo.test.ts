import { describe, expect, it } from "vitest";

import { workerAtivo } from "@/app/c/[org]/_aviso";

/** Worker falso: só o que `workerAtivo` lê (state + statechange). */
function worker(state: string) {
  const ouvintes: Array<() => void> = [];
  return {
    state,
    addEventListener: (_: string, f: () => void) => ouvintes.push(f),
    mudar(novo: string) {
      this.state = novo;
      ouvintes.forEach((f) => f());
    },
  };
}

describe("aviso diário — espera o worker do registro, não o `ready` da página", () => {
  it("já ativo: resolve na hora", async () => {
    await expect(workerAtivo({ installing: null, waiting: null, active: worker("activated") } as never)).resolves.toBeUndefined();
  });

  it("instalando: resolve quando ativa (a página aberta não importa)", async () => {
    const w = worker("installing");
    const p = workerAtivo({ installing: w, waiting: null, active: null } as never);
    w.mudar("installed");
    w.mudar("activated");
    await expect(p).resolves.toBeUndefined();
  });

  it("redundante: falha em vez de ficar em 'Ativando…' para sempre", async () => {
    const w = worker("installing");
    const p = workerAtivo({ installing: w, waiting: null, active: null } as never);
    w.mudar("redundant");
    await expect(p).rejects.toThrow("worker_redundante");
  });
});
