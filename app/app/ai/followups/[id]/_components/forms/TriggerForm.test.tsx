import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { triggerNodeConfigSchema } from "@/lib/followup/graph-schema";
import { EVENTOS_DA_CAKTO } from "@/lib/pagamentos/eventos-da-cakto";

vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (value: string) => value }));

const { TriggerForm } = await import("./TriggerForm");

/**
 * Caixa "Início" com origem Cakto: o que o formulário grava é o que o motor lê
 * (`eventoCaktoDoInicio`, `compra-cakto.ts`). Controle na tela sem efeito no motor
 * não passa: os eventos têm de ser os nomes que a Cakto manda.
 */
describe("formulário da caixa Início — origem Cakto", () => {
  afterEach(cleanup);

  it("escolher Cakto grava a origem com 'Compra aprovada' e oferece só os eventos que a Cakto manda", () => {
    const onChange = vi.fn();
    render(<TriggerForm config={{}} onChange={onChange} />);
    const [origem] = screen.getAllByRole("combobox");
    fireEvent.change(origem!, { target: { value: "cakto" } });

    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ integration: "cakto", event: "purchase_approved" }));
    const evento = screen.getAllByRole("combobox")[1]! as HTMLSelectElement;
    expect([...evento.options].map((o) => o.value)).toEqual([...EVENTOS_DA_CAKTO]);
    expect(screen.getByTestId("inicio-como-funciona-cakto")).toBeTruthy();
    expect(screen.queryByTestId("inicio-origem-em-construcao")).toBeNull();
  });

  it("os produtos digitados viram a lista da caixa, e a caixa passa no schema", () => {
    const onChange = vi.fn();
    render(<TriggerForm config={{ integration: "cakto", event: "pix_gerado" }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Produtos"), { target: { value: "Mapa do Ano, prod_9" } });

    const gravada = onChange.mock.lastCall![0];
    expect(gravada).toEqual({ integration: "cakto", event: "pix_gerado", products: ["Mapa do Ano", "prod_9"] });
    expect(triggerNodeConfigSchema.safeParse(gravada).success).toBe(true);
  });

  it("trocar a Cakto por outra origem não deixa o filtro de produto esquecido na caixa", () => {
    const onChange = vi.fn();
    render(<TriggerForm config={{ integration: "cakto", event: "pix_gerado", products: ["A"] }} onChange={onChange} />);
    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "whatsapp" } });
    expect(onChange.mock.lastCall![0]).not.toHaveProperty("products");
  });
});
