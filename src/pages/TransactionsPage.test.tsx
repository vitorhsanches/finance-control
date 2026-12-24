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

describe("TransactionsPage duplicate", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("duplicates a transaction with today's date and opens it filled for review", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
    const original = { ...expense, category: "Mercado", paymentMethod: "Crédito", accountOrCard: "Nubank", source: "import", externalHash: "hash-1" };
    render(<StatefulPage initial={[original]} />);

    fireEvent.click(screen.getByRole("button", { name: "Duplicar lançamento Mercado" }));

    expect(screen.getByRole("status")).toHaveTextContent("Lançamento “Mercado” duplicado. Confira os dados e salve as alterações.");
    expect(screen.getByLabelText("Descrição de Mercado")).toHaveValue("Mercado");
    expect(screen.getByLabelText("Data de Mercado")).toHaveValue("2026-07-15");
    expect(screen.getByLabelText("Categoria de Mercado")).toHaveValue("Mercado");
    expect(screen.getByLabelText("Conta/cartão de Mercado")).toHaveValue("Nubank");
    expect(screen.getByLabelText("Pagamento de Mercado")).toHaveValue("Crédito");
    expect(screen.getByLabelText("Tipo de Mercado")).toHaveValue("expense");

    fireEvent.click(screen.getByRole("button", { name: "Salvar Mercado" }));

    expect(screen.getAllByRole("button", { name: "Excluir lançamento Mercado" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Duplicar lançamento Mercado" })).toHaveLength(2);
    const summary = screen.getByLabelText("Resumo dos lançamentos");
    expect(summary).toHaveTextContent("SaídasR$ 500,00");
    expect(summary).toHaveTextContent("Lançamentos2");
  });

  it("keeps the copy visible in a past month by dating it on the first of that month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 22, 12, 0, 0));
    render(<StatefulPage initial={[income]} />);

    fireEvent.click(screen.getByRole("button", { name: "Duplicar lançamento Salário" }));

    expect(screen.getByLabelText("Data de Salário")).toHaveValue("2026-07-01");
    expect(screen.getByLabelText("Tipo de Salário")).toHaveValue("income");

    fireEvent.click(screen.getByRole("button", { name: "Salvar Salário" }));

    const summary = screen.getByLabelText("Resumo dos lançamentos");
    expect(summary).toHaveTextContent("EntradasR$ 6.000,00");
    expect(summary).toHaveTextContent("Lançamentos2");
  });
});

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

describe("TransactionsPage CSV export", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exports only the filtered rows as CSV", async () => {
    setup([income, expense]);
    fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "Casa" } });

    const createURL = vi.spyOn(URL, "createObjectURL");
    let downloadName = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloadName = this.download;
    });

    fireEvent.click(screen.getByRole("button", { name: /exportar csv/i }));

    expect(createURL).toHaveBeenCalledTimes(1);
    expect(downloadName).toBe("lancamentos-2026-07.csv");
    const blob = createURL.mock.calls[0][0] as Blob;
    expect(blob.type).toContain("text/csv");
    const content = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(content).toContain("Data;Descrição;Tipo;Categoria;Conta/cartão;Pagamento;Valor;Status");
    expect(content).toContain("02/07/2026;Mercado;Despesa;Casa;Conta;Pix;-250,00;Pago");
    expect(content).not.toContain("Salário");
  });

  it("disables the export button when no row matches", () => {
    setup([]);
    expect(screen.getByRole("button", { name: /exportar csv/i })).toBeDisabled();
  });
});
