import type { FinanceState, Installment } from '../types';
import { addMonths, daysRemainingInMonth, safeDateForMonth, toNumber, ym } from './utils';

export function getCardRule(state: FinanceState, cardName: string) {
  return state.settings.cardRules.find((rule) => rule.cardName === cardName) || { cardName, closingDay: 20, dueDay: 10 };
}

export function getFirstPaymentMonth(state: FinanceState, purchaseDate: string, cardName: string) {
  const purchaseMonth = ym(purchaseDate) || state.settings.selectedMonth;
  const rule = getCardRule(state, cardName);
  const purchaseDay = new Date(`${purchaseDate}T00:00:00`).getDate();
  const closingMonth = purchaseDay <= rule.closingDay ? purchaseMonth : addMonths(purchaseMonth, 1);
  return rule.dueDay > rule.closingDay ? closingMonth : addMonths(closingMonth, 1);
}

export function getInstallmentAmount(item: Installment) {
  const qty = Math.max(1, toNumber(item.installments));
  return toNumber(item.totalAmount) / qty;
}

export function getInstallmentDueDate(state: FinanceState, item: Installment, offset = 0) {
  const rule = getCardRule(state, item.cardName);
  const baseMonth = item.firstInstallmentMonth || getFirstPaymentMonth(state, item.purchaseDate, item.cardName);
  return safeDateForMonth(addMonths(baseMonth, offset), rule.dueDay);
}

export function getInstallmentsForMonth(state: FinanceState, month: string) {
  const rows: Array<{ item: Installment; installmentNumber: number; dueDate: string; amount: number }> = [];
  state.installments.forEach((item) => {
    const total = Math.max(1, toNumber(item.installments));
    const paid = Math.max(0, toNumber(item.paidInstallments));
    for (let i = paid; i < total; i += 1) {
      const dueDate = getInstallmentDueDate(state, item, i);
      if (ym(dueDate) === month) rows.push({ item, installmentNumber: i + 1, dueDate, amount: getInstallmentAmount(item) });
    }
  });
  return rows;
}

export function getMetrics(state: FinanceState, month: string) {
  const monthTransactions = state.transactions.filter((t) => ym(t.date) === month);
  const paidIncome = state.transactions.filter((t) => t.type === 'income' && t.paid).reduce((sum, t) => sum + toNumber(t.amount), 0);
  const paidExpenses = state.transactions.filter((t) => t.type === 'expense' && t.paid).reduce((sum, t) => sum + toNumber(t.amount), 0);
  const monthIncome = monthTransactions.filter((t) => t.type === 'income').reduce((sum, t) => sum + toNumber(t.amount), 0);
  const monthExpenses = monthTransactions.filter((t) => t.type === 'expense').reduce((sum, t) => sum + toNumber(t.amount), 0);
  const pendingBillsMonth = state.bills.filter((b) => ym(b.dueDate) === month && !b.paid).reduce((sum, b) => sum + toNumber(b.amount), 0);
  const installmentsMonth = getInstallmentsForMonth(state, month).reduce((sum, row) => sum + row.amount, 0);
  const investments = state.investments.reduce((sum, inv) => sum + toNumber(inv.currentAmount), 0);
  const openInstallments = state.installments.reduce((sum, item) => {
    const remaining = Math.max(0, toNumber(item.installments) - toNumber(item.paidInstallments));
    return sum + remaining * getInstallmentAmount(item);
  }, 0);
  const availableBalance = toNumber(state.settings.startingBalance) + paidIncome - paidExpenses;
  const expectedIncome = Math.max(0, toNumber(state.settings.monthlyIncomeEstimate) - monthIncome);
  const expectedEndBalance = availableBalance + expectedIncome - pendingBillsMonth - installmentsMonth;
  const safeToSpend = expectedEndBalance - toNumber(state.settings.monthlySavingGoal) - toNumber(state.settings.emergencyContribution);
  const dailyLimit = safeToSpend / daysRemainingInMonth(month);
  const netWorth = availableBalance + investments - openInstallments;

  return {
    availableBalance,
    monthIncome,
    monthExpenses,
    pendingBillsMonth,
    installmentsMonth,
    expectedEndBalance,
    safeToSpend,
    dailyLimit,
    investments,
    openInstallments,
    netWorth
  };
}

export function expensesByCategory(state: FinanceState, month: string) {
  const map = new Map<string, number>();
  state.transactions
    .filter((t) => t.type === 'expense' && ym(t.date) === month)
    .forEach((t) => map.set(t.category || 'Outros', (map.get(t.category || 'Outros') || 0) + toNumber(t.amount)));
  return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export type CategoryMonthComparison = {
  name: string;
  current: number;
  previous: number;
  difference: number;
};

export function monthExpenseComparison(state: FinanceState, month: string) {
  const previousMonth = addMonths(month, -1);
  const currentByCategory = new Map(expensesByCategory(state, month).map((row) => [row.name, row.value]));
  const previousByCategory = new Map(expensesByCategory(state, previousMonth).map((row) => [row.name, row.value]));
  const names = new Set([...currentByCategory.keys(), ...previousByCategory.keys()]);
  const categories: CategoryMonthComparison[] = [...names]
    .map((name) => {
      const current = currentByCategory.get(name) || 0;
      const previous = previousByCategory.get(name) || 0;
      return { name, current, previous, difference: current - previous };
    })
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference) || a.name.localeCompare(b.name));
  const currentTotal = categories.reduce((sum, row) => sum + row.current, 0);
  const previousTotal = categories.reduce((sum, row) => sum + row.previous, 0);
  return {
    previousMonth,
    currentTotal,
    previousTotal,
    difference: currentTotal - previousTotal,
    hasPreviousData: previousByCategory.size > 0,
    categories,
  };
}

export type CategoryCommitment = {
  name: string;
  realized: number;
  futureBills: number;
  installments: number;
};

export function commitmentsByCategory(state: FinanceState, month: string) {
  const map = new Map<string, CategoryCommitment>();
  const add = (
    category: string,
    source: 'realized' | 'futureBills' | 'installments',
    amount: number,
  ) => {
    const name = category || 'Outros';
    const row = map.get(name) || {
      name,
      realized: 0,
      futureBills: 0,
      installments: 0,
    };
    const value = toNumber(amount);
    row[source] += value;
    map.set(name, row);
  };

  state.transactions
    .filter((transaction) =>
      transaction.type === 'expense' &&
      transaction.paid &&
      ym(transaction.date) === month
    )
    .forEach((transaction) => add(transaction.category, 'realized', transaction.amount));
  state.bills
    .filter((bill) => !bill.paid && ym(bill.dueDate) === month)
    .forEach((bill) => add(bill.category, 'futureBills', bill.amount));
  getInstallmentsForMonth(state, month)
    .forEach((row) => add(row.item.category, 'installments', row.amount));

  return [...map.values()].sort(
    (a, b) =>
      (b.realized + b.futureBills + b.installments) -
      (a.realized + a.futureBills + a.installments)
  );
}

export function budgetRows(state: FinanceState, month: string) {
  return state.budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const spent = state.transactions
        .filter((t) => t.type === 'expense' && ym(t.date) === month && t.category === b.category)
        .reduce((sum, t) => sum + toNumber(t.amount), 0);
      return { ...b, spent, difference: toNumber(b.monthlyBudget) - spent };
    });
}

export const BUDGET_ALERT_THRESHOLD_PERCENT = 80;

export function budgetUsageAlerts(state: FinanceState, month: string) {
  return budgetRows(state, month)
    .filter((b) => toNumber(b.monthlyBudget) > 0)
    .map((b) => ({ ...b, usagePercent: (b.spent / toNumber(b.monthlyBudget)) * 100 }))
    .filter((b) => b.usagePercent >= BUDGET_ALERT_THRESHOLD_PERCENT)
    .sort((a, b) => b.usagePercent - a.usagePercent);
}

export function upcomingBills(state: FinanceState, days = 7) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const limit = new Date(today);
  limit.setDate(limit.getDate() + days);
  return state.bills
    .filter((b) => !b.paid)
    .filter((b) => {
      const d = new Date(`${b.dueDate}T00:00:00`);
      return d >= today && d <= limit;
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export type MonthEndProjection = {
  spentSoFar: number;
  daysElapsed: number;
  daysInMonth: number;
  daysRemaining: number;
  dailyRate: number;
  projectedTotal: number;
  budgetTotal: number;
  budgetDifference: number;
  hasBudget: boolean;
  willExceedBudget: boolean;
};

export function monthEndProjection(state: FinanceState, month: string, today = new Date()): MonthEndProjection {
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const todayMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const daysElapsed = month < todayMonth ? daysInMonth : month > todayMonth ? 0 : Math.min(today.getDate(), daysInMonth);
  const daysRemaining = daysInMonth - daysElapsed;
  const cutoff = `${month}-${String(daysElapsed).padStart(2, '0')}`;
  const spentSoFar = state.transactions
    .filter((t) => t.type === 'expense' && ym(t.date) === month && (daysElapsed === 0 ? false : t.date <= cutoff))
    .reduce((sum, t) => sum + toNumber(t.amount), 0);
  const dailyRate = daysElapsed > 0 ? spentSoFar / daysElapsed : 0;
  const projectedTotal = spentSoFar + dailyRate * daysRemaining;
  const budgetTotal = state.budgets
    .filter((b) => b.month === month)
    .reduce((sum, b) => sum + toNumber(b.monthlyBudget), 0);
  return {
    spentSoFar,
    daysElapsed,
    daysInMonth,
    daysRemaining,
    dailyRate,
    projectedTotal,
    budgetTotal,
    budgetDifference: budgetTotal - projectedTotal,
    hasBudget: budgetTotal > 0,
    willExceedBudget: budgetTotal > 0 && projectedTotal > budgetTotal,
  };
}
