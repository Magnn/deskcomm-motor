import { describe, expect, it } from "vitest";

import { textoParaOModelo } from "./chave";

describe("embedding pelo modelo local", () => {
  it("a pergunta leva a instrução do gte-Qwen2; o trecho indexado vai cru", () => {
    const m = "local/Alibaba-NLP/gte-Qwen2-1.5B-instruct";
    expect(textoParaOModelo("qual a vela?", m, "embedding_consultar")).toBe(
      "Instruct: Given a question, retrieve passages that answer the question\nQuery: qual a vela?",
    );
    expect(textoParaOModelo("1 vela branca", m, "embedding_indexar")).toBe("1 vela branca");
  });

  it("a OpenAI não recebe prefixo nenhum", () => {
    expect(textoParaOModelo("qual a vela?", "openai/text-embedding-3-small", "embedding_consultar")).toBe("qual a vela?");
  });
});
