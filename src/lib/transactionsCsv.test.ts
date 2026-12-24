import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { transactionsToCsv } from "./transactionsCsv";

const income: Transaction = {
  id: "in", date: "2026-07-01", description: "Salário", type: "income",
  category: "Salário", amount: 3000, paymentMethod: "Pix",
  accountOrCard: "Conta", essential: true, paid: true,
};
const expense: Transaction = {
  id: "out", date: "2026-07-02", description: "Mercado", type: "expense",
  category: "Casa", amount: 250.5, paymentMethod: "Débito",
  accountOrCard: "Nubank", essential: true, paid: false,
};

describe("transactionsToCsv", () => {
  it("gera cabeçalho e linhas com separador, data e decimal em português", () => {
    const csv = transactionsToCsv([income, expense]);
    expect(csv).toBe(
      "\uFEFFData;Descrição;Tipo;Categoria;Conta/cartão;Pagamento;Valor;Status\r\n" +
      "01/07/2026;Salário;Receita;Salário;Conta;Pix;3.000,00;Pago\r\n" +
      "02/07/2026;Mercado;Despesa;Casa;Nubank;Débito;-250,50;Pendente\r\n",
    );
  });

  it("escapa campos com separador, aspas e quebra de linha", () => {
    const tricky: Transaction = {
      ...expense,
      description: 'Padaria; "centro"\nsegunda linha',
      category: "Alimentação",
    };
    const csv = transactionsToCsv([tricky]);
    expect(csv).toContain('"Padaria; ""centro""\nsegunda linha"');
  });

  it("gera só o cabeçalho quando não há lançamentos", () => {
    expect(transactionsToCsv([])).toBe(
      "\uFEFFData;Descrição;Tipo;Categoria;Conta/cartão;Pagamento;Valor;Status\r\n",
    );
  });
});
