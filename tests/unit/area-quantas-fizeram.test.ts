/** "N pessoas fizeram este mês": pessoas DIFERENTES, pelo livro de receita, ligadas ao serviço pelo nome. */
import { describe, expect, it } from "vitest";

import { quantasFizeram } from "@/lib/area-do-cliente/dados";

describe("quantas fizeram", () => {
  it("conta pessoas, não pagamentos; entende o prefixo do checkout; ignora o que não é serviço", () => {
    const servicos = [
      { id: "coracao", nome: "Abertura do Coração" },
      { id: "limpeza", nome: "Limpeza e Proteção" },
    ];
    const r = quantasFizeram(
      [
        { contact_id: "ana", produto: "Abertura do Coração" },
        { contact_id: "ana", produto: "Abertura do Coração" },
        { contact_id: "bia", produto: "Trabalho Espiritual: Abertura do Coração" },
        { contact_id: "cris", produto: "Pergunta nova" },
        { contact_id: null, produto: "Limpeza e Proteção" },
      ],
      servicos,
    );
    expect(r.get("coracao")).toBe(2);
    expect(r.has("limpeza")).toBe(false);
  });
});
