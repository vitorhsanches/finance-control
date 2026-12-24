import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyState } from "../data/sample";
import type { FinanceState } from "../types";
import { TransactionsPage } from "./TransactionsPage";

function setup(transactions: FinanceState["transactions"]) {
  const state = emptyState();
  state.settings.selectedMonth = "2026-07";
  state.transactions = transactions;
  render(<TransactionsPage state={state} updateState={() => undefined} month="2026-07" onDeleteTransaction={async () => undefined} />);
}

const income = { id: "in", date: "2026-07-01", description: "Salário", type: "income" as const, category: "Salário", amount: 3000, paymentMethod: "Pix", accountOrCard: "Conta", essential: true, paid: true };
const expense = { id: "out", date: "2026-07-02", description: "Mercado", type: "expense" as const, category: "Casa", amount: 250, paymentMethod: "Pix", accountOrCard: "Conta", essential: true, paid: true };

describe("TransactionsPage summary", () => {
  it("renders entries, exits, balance and count from the filtered rows", () => {
    setup([income, expense]);
    const summary = screen.getByLabelText("Resumo dos lançamentos");
    expect(summary).toHaveTextContent("EntradasR$ 3.000,00");
    expect(summary).toHaveTextContent("SaídasR$ 250,00");
    expect(summary).toHaveTextContent("SaldoR$ 2.750,00");
    expect(summary).toHaveTextContent("Lançamentos2");
  });

  it("reacts to category and text filters and can be cleared", () => {
    setup([income, expense]);
    const summary = screen.getByLabelText("Resumo dos lançamentos");
    fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "Casa" } });
    expect(summary).toHaveTextContent("SaídasR$ 250,00");
    expect(summary).toHaveTextContent("Lançamentos1");
    fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "Todos" } });
    fireEvent.change(screen.getByPlaceholderText("Descrição, categoria ou conta"), { target: { value: "Salário" } });
    expect(summary).toHaveTextContent("EntradasR$ 3.000,00");
    expect(summary).toHaveTextContent("Lançamentos1");
    fireEvent.click(screen.getByRole("button", { name: /limpar/i }));
    expect(summary).toHaveTextContent("Lançamentos2");
  });

  it("shows zeroes for an empty period and excludes other collections", () => {
    setup([]);
    const summary = screen.getByLabelText("Resumo dos lançamentos");
    expect(summary).toHaveTextContent("EntradasR$ 0,00");
    expect(summary).toHaveTextContent("SaídasR$ 0,00");
    expect(summary).toHaveTextContent("SaldoR$ 0,00");
    expect(summary).toHaveTextContent("Lançamentos0");
  });
});

function StatefulPage({ initial }: { initial: FinanceState["transactions"] }) {
  const [state, setState] = useState<FinanceState>(() => {
    const base = emptyState();
    base.settings.selectedMonth = "2026-07";
    base.transactions = initial;
    return base;
  });
  return (
    <TransactionsPage
      state={state}
      updateState={(updater) => setState((previous) => updater(previous))}
      month="2026-07"
      onDeleteTransaction={async (id) => {
        setState((previous) => ({
          ...previous,
          transactions: previous.transactions.filter((item) => item.id !== id),
        }));
      }}
    />
  );
}

describe("TransactionsPage undo delete", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("shows an undo notice after deleting and restores the transaction", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<StatefulPage initial={[income, expense]} />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir lançamento Mercado" }));

    expect(await screen.findByRole("button", { name: "Desfazer" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Lançamento “Mercado” excluído.");
    expect(screen.queryByRole("button", { name: "Excluir lançamento Mercado" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));

    expect(screen.getByRole("button", { name: "Excluir lançamento Mercado" })).toBeInTheDocument();
    expect(screen.getByText("Lançamento restaurado.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desfazer" })).not.toBeInTheDocument();
    const summary = screen.getByLabelText("Resumo dos lançamentos");
    expect(summary).toHaveTextContent("SaídasR$ 250,00");
    expect(summary).toHaveTextContent("Lançamentos2");
  });

  it("hides the undo notice after the window expires", async () => {
    vi.useFakeTimers();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<StatefulPage initial={[income, expense]} />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir lançamento Mercado" }));
    await act(async () => undefined);
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(screen.queryByRole("button", { name: "Desfazer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir lançamento Mercado" })).not.toBeInTheDocument();
  });
});

describe("TransactionsPage quick date buttons", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("fills the date field with yesterday and today in one tap", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 10, 12));
    render(<StatefulPage initial={[expense]} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar lançamento Mercado" }));
    const dateInput = screen.getByLabelText("Data de Mercado");
    expect(dateInput).toHaveValue("2026-07-02");

    fireEvent.click(screen.getByRole("button", { name: "Data de ontem para Mercado" }));
    expect(dateInput).toHaveValue("2026-07-09");

    fireEvent.click(screen.getByRole("button", { name: "Data de hoje para Mercado" }));
    expect(dateInput).toHaveValue("2026-07-10");
  });
});
