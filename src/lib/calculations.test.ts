import { describe, expect, it } from 'vitest';
import { emptyState } from '../data/sample';
import {
  budgetRows,
  budgetUsageAlerts,
  commitmentsByCategory,
  expensesByCategory,
  getFirstPaymentMonth,
  getInstallmentAmount,
  getInstallmentsForMonth,
  getMetrics,
  monthEndProjection,
  monthExpenseComparison
} from './calculations';

function financeState() {
  const state = emptyState();
  state.settings.selectedMonth = '2026-07';
  state.settings.startingBalance = 1000;
  state.settings.monthlyIncomeEstimate = 3000;
  state.settings.monthlySavingGoal = 500;
  state.settings.emergencyContribution = 100;
  state.settings.cardRules = [{ cardName: 'Visa', closingDay: 20, dueDay: 10 }];
  state.transactions = [
    { id: 'income', date: '2026-07-05', description: 'Salário', type: 'income', category: 'Salário', amount: 3000, paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true },
    { id: 'food', date: '2026-07-08', description: 'Mercado', type: 'expense', category: 'Mercado', amount: 250.45, paymentMethod: 'Débito', accountOrCard: 'Conta', essential: true, paid: true },
    { id: 'fun', date: '2026-07-09', description: 'Cinema', type: 'expense', category: 'Lazer', amount: 50, paymentMethod: 'Crédito', accountOrCard: 'Visa', essential: false, paid: false }
  ];
  state.installments = [{ id: 'phone', purchaseDate: '2026-07-21', description: 'Celular', cardName: 'Visa', category: 'Compras', totalAmount: 1200, installments: 6, firstInstallmentMonth: '2026-09', paidInstallments: 0 }];
  state.budgets = [{ id: 'budget', month: '2026-07', category: 'Mercado', monthlyBudget: 400 }];
  return state;
}

describe('financial calculations', () => {
  it('calculates monthly totals and available balance', () => {
    const metrics = getMetrics(financeState(), '2026-07');
    expect(metrics.monthIncome).toBe(3000);
    expect(metrics.monthExpenses).toBe(300.45);
    expect(metrics.availableBalance).toBeCloseTo(3749.55);
    expect(metrics.openInstallments).toBe(1200);
  });

  it('groups expenses and calculates budget differences', () => {
    expect(expensesByCategory(financeState(), '2026-07')).toEqual([
      { name: 'Mercado', value: 250.45 },
      { name: 'Lazer', value: 50 }
    ]);
    expect(budgetRows(financeState(), '2026-07')[0]).toMatchObject({ spent: 250.45, difference: 149.55 });
  });

  it('handles card closing dates and installment projections', () => {
    const state = financeState();
    expect(getFirstPaymentMonth(state, '2026-07-21', 'Visa')).toBe('2026-09');
    expect(getInstallmentAmount(state.installments[0])).toBe(200);
    expect(getInstallmentsForMonth(state, '2026-09')).toHaveLength(1);
  });
});

describe('category commitments', () => {
  const transaction = (date = '2026-07-08') => ({
    id: 'expense', date, description: 'Mercado', type: 'expense' as const,
    category: 'Casa', amount: 100, paymentMethod: 'Pix', accountOrCard: 'Conta',
    essential: true, paid: true
  });
  const bill = (paid = false) => ({
    id: 'bill', dueDate: '2026-07-20', description: 'Internet', category: 'Casa',
    amount: 80, recurring: false, frequency: 'Única' as const, priority: 'Alta' as const, paid
  });
  const installment = () => ({
    id: 'installment', purchaseDate: '2026-06-01', description: 'Móvel', cardName: 'Visa',
    category: 'Casa', totalAmount: 600, installments: 6, firstInstallmentMonth: '2026-07',
    paidInstallments: 0
  });
  const stateForCommitments = () => {
    const state = emptyState();
    state.settings.cardRules = [{ cardName: 'Visa', closingDay: 20, dueDay: 10 }];
    return state;
  };

  it('groups only expense transactions as realized', () => {
    const state = stateForCommitments();
    state.transactions = [transaction()];
    expect(commitmentsByCategory(state, '2026-07')).toEqual([
      { name: 'Casa', realized: 100, futureBills: 0, installments: 0 }
    ]);
  });

  it('does not include pending expense transactions as realized', () => {
    const state = stateForCommitments();
    state.transactions = [{ ...transaction(), paid: false }];
    expect(commitmentsByCategory(state, '2026-07')).toEqual([]);
  });

  it('includes paid expense transactions as realized', () => {
    const state = stateForCommitments();
    state.transactions = [transaction()];
    expect(commitmentsByCategory(state, '2026-07')[0]).toMatchObject({ realized: 100 });
  });

  it('groups only unpaid future bills', () => {
    const state = stateForCommitments();
    state.bills = [bill()];
    expect(commitmentsByCategory(state, '2026-07')[0]).toMatchObject({ futureBills: 80 });
  });

  it('groups only installments projected for the month', () => {
    const state = stateForCommitments();
    state.installments = [installment()];
    expect(commitmentsByCategory(state, '2026-07')[0]).toMatchObject({ installments: 100 });
  });

  it('combines the three sources while keeping them separate', () => {
    const state = stateForCommitments();
    state.transactions = [transaction()];
    state.bills = [bill()];
    state.installments = [installment()];
    expect(commitmentsByCategory(state, '2026-07')[0]).toEqual({
      name: 'Casa', realized: 100, futureBills: 80, installments: 100
    });
  });

  it('does not count a paid bill in addition to its generated transaction', () => {
    const state = stateForCommitments();
    state.transactions = [{ ...transaction(), source: 'future-bill:bill' }];
    state.bills = [bill(true)];
    expect(commitmentsByCategory(state, '2026-07')[0]).toMatchObject({
      realized: 100, futureBills: 0
    });
  });

  it('recalculates commitments when the selected month changes', () => {
    const state = stateForCommitments();
    state.transactions = [transaction(), { ...transaction('2026-08-08'), id: 'august', amount: 40 }];
    state.bills = [bill()];
    state.installments = [installment()];
    expect(commitmentsByCategory(state, '2026-07')[0]).toMatchObject({ realized: 100, futureBills: 80, installments: 100 });
    expect(commitmentsByCategory(state, '2026-08')[0]).toEqual({
      name: 'Casa', realized: 40, futureBills: 0, installments: 100
    });
  });
});

describe('month expense comparison', () => {
  const expense = (id: string, date: string, category: string, amount: number) => ({
    id, date, description: id, type: 'expense' as const, category, amount,
    paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true
  });

  it('compares totals and categories ordered by largest variation', () => {
    const state = emptyState();
    state.transactions = [
      expense('a', '2026-07-05', 'Mercado', 300),
      expense('b', '2026-06-05', 'Mercado', 100),
      expense('c', '2026-07-06', 'Lazer', 50),
      expense('d', '2026-06-06', 'Transporte', 80),
      { ...expense('income', '2026-07-01', 'Salário', 1000), type: 'income' as const }
    ];
    const comparison = monthExpenseComparison(state, '2026-07');
    expect(comparison.previousMonth).toBe('2026-06');
    expect(comparison.currentTotal).toBe(350);
    expect(comparison.previousTotal).toBe(180);
    expect(comparison.difference).toBe(170);
    expect(comparison.hasPreviousData).toBe(true);
    expect(comparison.categories).toEqual([
      { name: 'Mercado', current: 300, previous: 100, difference: 200 },
      { name: 'Transporte', current: 0, previous: 80, difference: -80 },
      { name: 'Lazer', current: 50, previous: 0, difference: 50 }
    ]);
  });

  it('reports no previous data instead of inventing a comparison', () => {
    const state = emptyState();
    state.transactions = [expense('a', '2026-07-05', 'Mercado', 300)];
    const comparison = monthExpenseComparison(state, '2026-07');
    expect(comparison.hasPreviousData).toBe(false);
    expect(comparison.previousTotal).toBe(0);
    expect(comparison.categories).toEqual([
      { name: 'Mercado', current: 300, previous: 0, difference: 300 }
    ]);
  });

  it('crosses the year boundary for the previous month', () => {
    const state = emptyState();
    state.transactions = [expense('a', '2026-12-05', 'Mercado', 100)];
    expect(monthExpenseComparison(state, '2027-01').previousMonth).toBe('2026-12');
    expect(monthExpenseComparison(state, '2027-01').hasPreviousData).toBe(true);
  });
});

describe('budget usage alerts', () => {
  it('flags categories at 80 percent or more, sorted by usage, ignoring zero budgets', () => {
    const state = financeState();
    state.budgets = [
      { id: 'close', month: '2026-07', category: 'Mercado', monthlyBudget: 300 },
      { id: 'over', month: '2026-07', category: 'Lazer', monthlyBudget: 40 },
      { id: 'safe', month: '2026-07', category: 'Casa', monthlyBudget: 100 },
      { id: 'zero', month: '2026-07', category: 'Compras', monthlyBudget: 0 }
    ];
    const alerts = budgetUsageAlerts(state, '2026-07');
    expect(alerts.map((a) => a.id)).toEqual(['over', 'close']);
    expect(alerts[0].usagePercent).toBeCloseTo(125);
    expect(alerts[1].usagePercent).toBeCloseTo(83.48, 1);
  });

  it('returns nothing when every category is below the threshold', () => {
    expect(budgetUsageAlerts(financeState(), '2026-07')).toEqual([]);
  });
});

describe('month end projection', () => {
  it('projects the month total from the daily spending rate and compares with the budget', () => {
    const state = financeState();
    const projection = monthEndProjection(state, '2026-07', new Date(2026, 6, 10));
    expect(projection.spentSoFar).toBeCloseTo(300.45);
    expect(projection.daysElapsed).toBe(10);
    expect(projection.daysInMonth).toBe(31);
    expect(projection.daysRemaining).toBe(21);
    expect(projection.dailyRate).toBeCloseTo(30.045);
    expect(projection.projectedTotal).toBeCloseTo(931.395);
    expect(projection.budgetTotal).toBe(400);
    expect(projection.willExceedBudget).toBe(true);
  });

  it('ignores future-dated expenses and handles months without budget', () => {
    const state = financeState();
    state.budgets = [];
    state.transactions.push({ id: 'future', date: '2026-07-25', description: 'Futuro', type: 'expense', category: 'Lazer', amount: 1000, paymentMethod: 'Pix', accountOrCard: 'Conta', essential: false, paid: false });
    const projection = monthEndProjection(state, '2026-07', new Date(2026, 6, 10));
    expect(projection.spentSoFar).toBeCloseTo(300.45);
    expect(projection.hasBudget).toBe(false);
    expect(projection.willExceedBudget).toBe(false);
  });

  it('treats a past month as fully elapsed', () => {
    const projection = monthEndProjection(financeState(), '2026-07', new Date(2026, 7, 5));
    expect(projection.daysElapsed).toBe(31);
    expect(projection.daysRemaining).toBe(0);
    expect(projection.projectedTotal).toBeCloseTo(300.45);
  });
});
