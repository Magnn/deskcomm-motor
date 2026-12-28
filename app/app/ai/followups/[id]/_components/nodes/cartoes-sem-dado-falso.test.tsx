/**
 * O cartão é o que o dono do fluxo lê sem abrir o nó — então não pode afirmar o
 * que a configuração não diz. Guarda as correções do #67: o cartão de GPT
 * mostrava "gpt-4o-mini" sem modelo salvo; o de Pergunta, a chave "resposta"
 * inventada; o de Condição dizia "é igual a" para qualquer operador e "Tag" /
 * "valor" / "vazio" no lugar do valor; e onze nós não repassavam `simulating`.
 */
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { fraseDaCondicao } from "@/lib/followup/vocabulario";
import { AbSplitNode } from "./AbSplitNode";
import { AiGenericNode } from "./AiGenericNode";
import { AddNoteNode } from "./AddNoteNode";
import { ApiCallNode } from "./ApiCallNode";
import { CollectNode } from "./CollectNode";
import { ConditionNode } from "./ConditionNode";
import { NotifyAgentNode } from "./NotifyAgentNode";
import { formatarTempoEspera } from "./WaitNode";

vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (value: string) => value }));
vi.mock("../EtapasDoFluxo", () => ({
  useEtapasDoFluxo: () => ({ etapas: [], carregando: false, falhou: false, nomes: {} }),
}));
vi.mock("@xyflow/react", () => ({
  Handle: () => null,
  Position: { Top: "top", Right: "right", Bottom: "bottom", Left: "left" },
  useEdges: () => [],
  NodeToolbar: () => null,
}));

type Props = Parameters<typeof AiGenericNode>[0];

function props(type: string, config: Record<string, unknown>, extra: Record<string, unknown> = {}): Props {
  return { id: "n1", selected: false, data: { label: "Nó", config, ...extra }, type } as unknown as Props;
}

describe("cartões não afirmam o que a configuração não diz", () => {
  it("GPT: sem modelo salvo, diz que é o modelo padrão — não inventa um", () => {
    render(<AiGenericNode {...props("ai_generic", { prompt: "Resuma.", save_to: { kind: "lead_custom", key: "r" } })} />);
    expect(screen.getByText("Modelo padrão")).toBeTruthy();
    expect(screen.queryByText(/gpt-4o-mini/)).toBeNull();
  });

  it("GPT: mostra o modelo que ESTÁ na configuração", () => {
    render(<AiGenericNode {...props("ai_generic", { prompt: "Resuma.", modelo_gpt: "gpt-4.1" })} />);
    expect(screen.getByText("gpt-4.1")).toBeTruthy();
  });

  it("Pergunta: sem chave, não mostra a chave inventada {{resposta}}", () => {
    render(<CollectNode {...props("collect", { label: "Cidade", type: "text", required: true })} />);
    expect(screen.queryByText(/resposta/)).toBeNull();
  });

  it("Pergunta: mostra a chave configurada", () => {
    render(<CollectNode {...props("collect", { key: "cidade", label: "Cidade", type: "text", required: true })} />);
    expect(screen.getByText("{{cidade}}")).toBeTruthy();
  });

  for (const branching of ["single", "per_check"] as const) {
    it(`Condição (${branching}): cada regra pela frase do operador real, sem valor inventado`, () => {
      const checks = [
        { field: "steps_taken", op: "gte", value: 0 },
        { field: "tag", op: "neq", value: "vip" },
      ] as const;
      render(<ConditionNode {...props("condition", { combinator: "and", branching, checks })} />);
      for (const c of checks) expect(screen.getByText(fraseDaCondicao(c.field, c.op, c.value))).toBeTruthy();
      expect(screen.queryByText(/é igual a/)).toBeNull();
      for (const falso of ["vazio", "valor", "Tag"]) expect(screen.queryByText(falso)).toBeNull();
    });
  }
});

describe("o simulador destaca o nó em que está parado", () => {
  const casos: Array<[string, (p: Props) => ReactElement, Record<string, unknown>]> = [
    ["ab_split", (p) => <AbSplitNode {...p} />, { branches: [{ id: "a", label: "A", percent: 50 }, { id: "b", label: "B", percent: 50 }] }],
    ["add_note", (p) => <AddNoteNode {...p} />, { body: "nota" }],
    ["notify_agent", (p) => <NotifyAgentNode {...p} />, { message: "aviso" }],
    ["api_call", (p) => <ApiCallNode {...p} />, { method: "POST", url: "https://example.com/webhook", headers: [], actions: [] }],
  ];

  for (const [tipo, montar, config] of casos) {
    it(`${tipo} repassa simulating ao cartão`, () => {
      render(montar(props(tipo, config, { simulating: true })));
      expect(document.querySelector("[data-simulating]")).not.toBeNull();
    });
  }
});

describe("formatarTempoEspera — espera inteligente", () => {
  const H = 3_600_000;
  const D = 86_400_000;

  it("múltiplos de dia saem em dias (antes saíam como '24 a 48 horas')", () => {
    expect(formatarTempoEspera({ mode: "smart", min_ms: D, max_ms: 2 * D } as never)).toBe("1 a 2 dias");
  });

  it("múltiplos de hora que não são de dia seguem em horas", () => {
    expect(formatarTempoEspera({ mode: "smart", min_ms: 2 * H, max_ms: 5 * H } as never)).toBe("2 a 5 horas");
  });
});
