// O anúncio do concorrente (22/12/2026): a estrutura entra no gerador; o texto e a marca dele nunca saem no nosso.
import { describe, expect, it } from "vitest";

import { conferir } from "./gerar";
import { blocoDoConcorrente, type Dissecacao, dissecarConcorrente, lerDissecacao, trechosCopiados } from "./concorrente";
import type { DepsDoRaioX } from "./raio-x";

const D: Dissecacao = lerDissecacao(
  JSON.stringify({
    formato: "imagem única",
    gancho: "Ele ainda pensa em você?",
    promessa: "descobrir o que ele sente",
    oferta: "leitura por R$ 19",
    prova: "",
    gatilho: "curiosidade",
    nivel: "consciente_do_problema",
    chamada: "Enviar mensagem",
    estrutura: ["pergunta de desejo", "promessa", "preço baixo"],
    por_que_funciona: "a pergunta é a dúvida da leitora",
    texto_lido: "Descubra hoje se ele ainda pensa em você com a Taróloga Luna. Leitura completa por apenas R$ 19!",
    marca: "Taróloga Luna",
  }),
)!;

describe("a trava contra cópia", () => {
  it("6 palavras seguidas iguais (mesmo com outra caixa, acento e pontuação) bloqueiam", () => {
    const achados = trechosCopiados("DESCUBRA hoje se ele ainda pensa em voce, e entenda o que mudou.", D);
    expect(achados.map((a) => a.regra)).toEqual(["copia_do_concorrente"]);
    expect(achados[0]!.gravidade).toBe("bloqueia");
  });

  it("5 palavras iguais é coincidência de língua, não cópia", () => {
    expect(trechosCopiados("Será que ele ainda pensa em mim nessa noite?", D)).toEqual([]);
  });

  it("a marca do concorrente bloqueia, em qualquer caixa e sem acento", () => {
    expect(trechosCopiados("Melhor que a tarologa luna: fale com a gente", D).map((a) => a.regra)).toEqual(["marca_do_concorrente"]);
  });

  it("vale também para a fala do vídeo", () => {
    const comFala = { ...D, texto_lido: "", falas: ["eu fiz a leitura e no mesmo dia ele me procurou"] };
    expect(trechosCopiados("Fiz a leitura e no mesmo dia ele me procurou de novo.", comFala).map((a) => a.regra)).toEqual(["copia_do_concorrente"]);
  });
});

describe("a moldura da Biblioteca", () => {
  const ler = async (extra: Record<string, string>) => {
    const deps = { olhar: async () => JSON.stringify({ ...D, ...extra }) } as unknown as DepsDoRaioX;
    return (await dissecarConcorrente(Buffer.from("x"), "image/png", deps)).moldura;
  };
  it("o print com a moldura traz a identificação e a data; valor torto vira vazio, nunca palpite", async () => {
    expect(await ler({ biblioteca_id: "1234567890123", no_ar_desde: "2026-11-20" })).toEqual({ biblioteca_id: "1234567890123", no_ar_desde: "2026-11-20" });
    expect(await ler({ biblioteca_id: "não aparece", no_ar_desde: "20 de nov" })).toEqual({ biblioteca_id: null, no_ar_desde: null });
    expect(await ler({})).toEqual({ biblioteca_id: null, no_ar_desde: null });
  });
});

describe("a dissecação", () => {
  it("o bloco do gerador leva a estrutura e proíbe o texto, a marca e a oferta dele", () => {
    const b = blocoDoConcorrente(D);
    expect(b).toContain("pergunta de desejo → promessa → preço baixo");
    expect(b).toMatch(/NUNCA use frase, marca/);
    expect(b).not.toContain("R$ 19");
    expect(b).not.toContain("Taróloga Luna");
  });

  it("nível fora da lista não derruba a leitura", () => {
    expect(lerDissecacao(JSON.stringify({ nivel: "quente" }))?.nivel).toBe("consciente_do_problema");
  });

  it("o print vai à visão com o tipo real dele, e o fiscal lê o que o concorrente promete", async () => {
    const tipos: string[] = [];
    const deps: DepsDoRaioX = {
      transcriber: { transcribe: async () => "" },
      olhar: async (_b, mime) => {
        tipos.push(mime);
        return JSON.stringify({ gancho: "x", texto_lido: "Resultado garantido em 7 dias ou seu dinheiro de volta" });
      },
    };
    const r = await dissecarConcorrente(Buffer.from([1]), "image/png", deps);
    expect(tipos).toEqual(["image/png"]);
    expect(r.riscos.length).toBeGreaterThan(0);
  });
});

describe("o gerador confere cada ângulo", () => {
  const angulo = (titulo: string) =>
    ({
      nome: "x", gatilho: "curiosidade", ideia_central: "", consciencia: "consciente_do_problema", baseado_em: "", gancho: "Ele mudou com você?",
      ganchos_alternativos: [], texto_principal: "Converse com a nossa cigana.", titulo, descricao: "", botao: "Enviar mensagem",
      roteiro_video: [], carrossel: [], por_que_funciona: "",
    }) as unknown as Parameters<typeof conferir>[0];

  it("com concorrente no briefing, a cópia vira bloqueio (e vai para a mesma reescrita do fiscal)", () => {
    expect(conferir(angulo("Leitura completa por apenas R$ 19 hoje"), { concorrente: D }).map((a) => a.regra)).toContain("copia_do_concorrente");
  });

  it("sem concorrente, só o fiscal da Meta", () => {
    expect(conferir(angulo("Leitura completa por apenas R$ 19 hoje"), {})).toEqual([]);
  });

  it("ausência escrita por extenso é vazio: não aparece na tela nem vira marca a barrar", () => {
    const d = lerDissecacao(
      JSON.stringify({ formato: "vídeo falado", gancho: "Senta aqui", oferta: "vazio", prova: "Nenhum.", chamada: "N/A", marca: "vazio", nivel: "inconsciente" }),
    );
    expect(d).toMatchObject({ oferta: "", prova: "", chamada: "", marca: "" });
    expect(conferir(angulo("O vazio que ficou depois que ele foi embora"), { concorrente: d! })
      .some((a) => a.regra === "marca_do_concorrente")).toBe(false);
  });

  it("texto que só começa com a palavra continua inteiro", () => {
    expect(lerDissecacao(JSON.stringify({ oferta: "Sem taxa na primeira consulta" }))?.oferta).toBe("Sem taxa na primeira consulta");
  });
});
