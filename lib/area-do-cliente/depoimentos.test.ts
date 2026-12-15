import { describe, expect, it } from "vitest";

import { caminhoDoAudioDaAreaSchema, caminhoNaPagina, coletadosDosAgentes, comODepoimento, MAX_DEPOIMENTOS_NA_PAGINA, semODepoimento, textoDoDepoimento } from "./depoimentos";

const ORG = "11111111-2222-3333-4444-555555555555";

describe("os depoimentos da página", () => {
  it("só os coletados na conversa desta org, sem repetir", () => {
    const lista = coletadosDosAgentes(ORG, [
      [
        { storage_path: `${ORG}/provas/amor-1.ogg`, descricao: "cadastrado à mão" },
        { storage_path: `${ORG}/provas/coletados/m1.ogg`, descricao: "(amor) cliente conta que o marido voltou", assunto: "amor" },
      ],
      [{ storage_path: `${ORG}/provas/coletados/m1.ogg`, descricao: "(amor) cliente conta que o marido voltou", assunto: "amor" }],
      [{ storage_path: `outra-org/provas/coletados/m2.ogg`, descricao: "(amor) x", assunto: "amor" }],
      null,
    ]);
    expect(lista).toEqual([{ storage_path: `${ORG}/provas/coletados/m1.ogg`, assunto: "amor", texto: "Contou que o marido voltou." }]);
  });

  it("texto da página parte da descrição", () => {
    expect(textoDoDepoimento("(trabalho) cliente conta que conseguiu o emprego!")).toBe("Contou que conseguiu o emprego!");
    expect(textoDoDepoimento("(outro) ")).toBe("");
  });

  it("a cópia pública passa no schema do caminho", () => {
    const c = caminhoNaPagina(ORG, `${ORG}/provas/coletados/abc-123.ogg`);
    expect(c).toBe(`${ORG}/depoimentos/abc-123.ogg`);
    expect(caminhoDoAudioDaAreaSchema.safeParse(c).success).toBe(true);
    expect(caminhoDoAudioDaAreaSchema.safeParse(`${ORG}/depoimentos/../x.ogg`).success).toBe(false);
  });

  it("publicar troca o mesmo áudio, respeita o teto; tirar remove", () => {
    const um = { nome: "Cliente", texto: "a", audio: "x.ogg" };
    const r = comODepoimento([um], { ...um, texto: "b" });
    expect(r).toEqual({ ok: true, lista: [{ ...um, texto: "b" }] });
    const cheia = Array.from({ length: MAX_DEPOIMENTOS_NA_PAGINA }, (_, i) => ({ nome: "C", texto: String(i) }));
    expect(comODepoimento(cheia, um)).toEqual({ ok: false, motivo: "cheia" });
    expect(semODepoimento([um, { nome: "M", texto: "manual" }], "x.ogg")).toEqual([{ nome: "M", texto: "manual" }]);
  });
});

describe("depoimento vindo do 'Aconteceu?'", () => {
  it("publica, atualiza e tira pela história, sem mexer no áudio nem no cadastrado à mão", () => {
    const audio = { nome: "Cliente", texto: "a", audio: "x.ogg" };
    const manual = { nome: "M", texto: "manual" };
    const r = comODepoimento([audio, manual], { nome: "Cliente", texto: "ele voltou", relato: "r1" });
    expect(r.ok && r.lista).toHaveLength(3);
    const r2 = comODepoimento(r.ok ? r.lista : [], { nome: "Cliente", texto: "ele voltou e casamos", relato: "r1" });
    expect(r2.ok && r2.lista.filter((d) => d.relato === "r1").map((d) => d.texto)).toEqual(["ele voltou e casamos"]);
    expect(semODepoimento(r2.ok ? r2.lista : [], "r1")).toEqual([audio, manual]);
  });
});
