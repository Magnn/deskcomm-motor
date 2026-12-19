import { describe, expect, it } from "vitest";

import { avaliar, textoDaVolta, type Medicao, type NumeroMedido } from "./sinais";

const numero = (n: Partial<NumeroMedido> = {}): NumeroMedido => ({
  final: "5416",
  status: "WORKING",
  entradaUltimaHora: 40,
  mediaDaHora: 45,
  emUso: true,
  ...n,
});

const normal = (m: Partial<Medicao> = {}): Medicao => ({
  conversasSemResposta: 3,
  numeros: [numero(), numero({ final: "7336" })],
  clientesComChaveRecusada: 1,
  ...m,
});

describe("avaliar", () => {
  it("dia normal (medido: 0–5 sem resposta, 0–1 chave recusada) não alerta nada", () => {
    expect(avaliar(normal())).toEqual([]);
    expect(avaliar(normal({ conversasSemResposta: 9 }))).toEqual([]);
  });

  it("pane da IA de 17/12 (13 conversas às 19:45) alerta que a IA parou", () => {
    const [a, ...resto] = avaliar(normal({ conversasSemResposta: 13 }));
    expect(resto).toEqual([]);
    expect(a!.titulo).toBe("Operação: a IA parou de responder");
    expect(a!.corpo).toContain("13 conversas");
  });

  it("número fora do ar alerta; sessão sem uso nos últimos 7 dias não", () => {
    const alertas = avaliar(
      normal({ numeros: [numero({ status: "FAILED" }), numero({ final: "3056", status: "STOPPED", emUso: false })] }),
    );
    expect(alertas.map((a) => a.titulo)).toEqual(["Operação: número final 5416 fora do ar"]);
  });

  it("número ligado sem entrada por 1 h alerta só onde o horário costuma ter movimento", () => {
    const alertas = avaliar(
      normal({
        numeros: [
          numero({ final: "5617", entradaUltimaHora: 0, mediaDaHora: 38 }),
          numero({ final: "7336", entradaUltimaHora: 0, mediaDaHora: 4 }), // madrugada: silêncio é normal
        ],
      }),
    );
    expect(alertas.map((a) => a.titulo)).toEqual(["Operação: número final 5617 sem receber mensagens"]);
    expect(alertas[0]!.corpo).toContain("38 por hora");
  });

  it("pane da chave de 13/12 (2 clientes no dia) alerta", () => {
    expect(avaliar(normal({ clientesComChaveRecusada: 2 })).map((a) => a.titulo)).toEqual([
      "Operação: clientes não conseguem pagar com a chave Pix",
    ]);
  });

  it("o título é estável entre rodadas, para a rodada reconhecer o mesmo aviso", () => {
    const a = avaliar(normal({ conversasSemResposta: 20 }))[0];
    const b = avaliar(normal({ conversasSemResposta: 55 }))[0];
    expect(a!.titulo).toBe(b!.titulo);
  });
});

describe("textoDaVolta", () => {
  const abertura = new Date("2026-12-17T23:45:00Z");
  it("diz o que voltou e quanto durou", () => {
    expect(textoDaVolta("Operação: a IA parou de responder", abertura, new Date("2026-12-18T00:25:00Z"))).toBe(
      "Resolvido: a IA parou de responder. Voltou ao normal depois de 40 min.",
    );
    expect(textoDaVolta("Operação: a IA parou de responder", abertura, new Date("2026-12-18T12:45:00Z"))).toBe(
      "Resolvido: a IA parou de responder. Voltou ao normal depois de 13,0 h.",
    );
  });
});
