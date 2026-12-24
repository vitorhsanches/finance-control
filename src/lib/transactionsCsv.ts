import type { Transaction } from "../types";
import { formatDate, toNumber } from "./utils";

// CSV pensado para abrir direto no Excel em português: separador ";",
// decimal com vírgula, data dd/mm/aaaa e BOM UTF-8 para os acentos.
const SEPARATOR = ";";
const HEADER = ["Data", "Descrição", "Tipo", "Categoria", "Conta/cartão", "Pagamento", "Valor", "Status"];

function escapeField(value: string): string {
  if (/[";\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatAmount(transaction: Transaction): string {
  const absolute = Math.abs(toNumber(transaction.amount));
  const signed = transaction.type === "expense" ? -absolute : absolute;
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(signed);
}

export function transactionsToCsv(transactions: Transaction[]): string {
  const lines = [HEADER.join(SEPARATOR)];
  for (const transaction of transactions) {
    lines.push([
      formatDate(transaction.date),
      transaction.description,
      transaction.type === "income" ? "Receita" : "Despesa",
      transaction.category,
      transaction.accountOrCard,
      transaction.paymentMethod,
      formatAmount(transaction),
      transaction.paid ? "Pago" : "Pendente",
    ].map(escapeField).join(SEPARATOR));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
