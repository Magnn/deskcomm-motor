/** O painel cumprimenta a pessoa pelo primeiro nome — nunca a razão social, nem o nome provisório da instalação. */
import { describe, expect, it } from "vitest";

import { NOME_PROVISORIO_DO_DONO, primeiroNomeParaCumprimentar } from "@/lib/auth/nome-provisorio";

describe("saudação do painel", () => {
  it("primeiro nome; vazio e provisório não viram nome", () => {
    expect(primeiroNomeParaCumprimentar("  Ana Maria Souza ")).toBe("Ana");
    expect(primeiroNomeParaCumprimentar(NOME_PROVISORIO_DO_DONO)).toBeNull();
    expect(primeiroNomeParaCumprimentar("   ")).toBeNull();
    expect(primeiroNomeParaCumprimentar(null)).toBeNull();
  });
});
