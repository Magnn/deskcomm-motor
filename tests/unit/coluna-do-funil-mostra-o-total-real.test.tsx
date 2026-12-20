// A COLUNA DO FUNIL DIZ QUANTOS NEGÓCIOS A ETAPA TEM, NÃO QUANTOS CARREGARAM.
//
// Medido em 20/12/2026: funil "Clientes" com 9.529 negócios, 4.358 só em "Negociando". O quadro
// passou a trazer os primeiros de cada coluna (`LEADS_POR_COLUNA`) e o total real em
// `stage_totals`; a coluna mostra o total, avisa que está cortada e não soma o valor de uma parte.

import { render, screen } from "@testing-library/react";
import { DragDropContext } from "@hello-pangea/dnd";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (s: string) => s }));
// O CARTÃO não é o assunto: ele arrasta react-query, AuthProvider e as
// mutações de ganhar/perder atrás de si. O que se mede aqui é a FAIXA DE
// TOTAL no topo da coluna, que não depende de nada disso.
vi.mock("@/components/kanban/KanbanCard", () => ({
  KanbanCard: ({ lead }: { lead: { id: string } }) => <div data-testid={`cartao-${lead.id}`} />,
}));

import { StageColumn } from "@/components/kanban/StageColumn";
import type { Lead } from "@/lib/types/leads";
import type { Stage } from "@/lib/kanban/types";

const etapa = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  pipeline_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  name: "Em negociação",
  position: 1,
  color: null,
} as unknown as Stage;

function lead(over: Partial<Lead>): Lead {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    organization_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    pipeline_id: etapa.pipeline_id,
    stage_id: etapa.id,
    title: "Negócio",
    description: null,
    contact_id: null,
    value_cents: 24990,
    currency: "BRL",
    owner_user_id: null,
    owner_agent_id: null,
    owner_kind: null,
    status: "open",
    tags: [],
    position_in_stage: 1000,
    created_at: "2026-09-01T12:00:00Z",
    updated_at: "2026-09-01T12:00:00Z",
    ...over,
  } as unknown as Lead;
}

function montar(leads: Lead[], total?: number) {
  return render(
    <DragDropContext onDragEnd={() => {}}>
      <StageColumn stage={etapa} leads={leads} pipelineId={etapa.pipeline_id} total={total} />
    </DragDropContext>,
  );
}

const dois = () => [lead({ id: "l1" }), lead({ id: "l2", position_in_stage: 2000 })];

describe("coluna do funil com mais negócios do que os carregados", () => {
  it("⭐ o crachá mostra o total da etapa e a coluna avisa que está cortada", () => {
    montar(dois(), 4358);

    expect(screen.getByText("4.358")).toBeTruthy();
    expect(screen.getByTestId("coluna-cortada").textContent).toBe(
      "Mostrando os primeiros 2 de 4.358. Os demais estão em Contatos.",
    );
  });

  it("cortada, não soma o valor: a soma de uma parte seria um número errado", () => {
    montar(dois(), 4358);

    expect(screen.queryByText((t) => t.includes("499,80") || t.includes("499.80"))).toBeNull();
  });

  it("inteira (total = carregados), segue como sempre: soma e sem aviso", () => {
    montar(dois(), 2);

    expect(screen.queryByTestId("coluna-cortada")).toBeNull();
    expect(screen.getByText((t) => t.includes("499,80"))).toBeTruthy();
  });

  it("sem total (filtro ativo), conta o que está na tela", () => {
    montar(dois());

    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.queryByTestId("coluna-cortada")).toBeNull();
  });
});
