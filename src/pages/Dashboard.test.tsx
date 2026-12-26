import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { emptyState } from '../data/sample';
import { Dashboard } from './Dashboard';

vi.mock('recharts', () => ({
  Area: () => null,
  AreaChart: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Bar: ({ name, stackId }: { name: string; stackId?: string }) => (
    <div data-testid={`bar-${name}`} data-stack-id={stackId || ''} />
  ),
  BarChart: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  CartesianGrid: () => null,
  Legend: () => null,
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

describe('Dashboard commitments chart', () => {
  it('keeps commitment states grouped and separate without a shared stack', () => {
    const state = emptyState();
    state.settings.selectedMonth = '2026-07';
    state.transactions = [{
      id: 'realized', date: '2026-07-08', description: 'Pago', type: 'expense',
      category: 'Casa', amount: 100, paymentMethod: 'Pix', accountOrCard: 'Conta',
      essential: true, paid: true,
    }];
    state.bills = [{
      id: 'bill', dueDate: '2026-07-20', description: 'Conta', category: 'Casa',
      amount: 80, recurring: false, frequency: 'Única', priority: 'Alta', paid: false,
    }];
    state.installments = [{
      id: 'installment', purchaseDate: '2026-06-01', description: 'Compra', cardName: 'Visa',
      category: 'Casa', totalAmount: 600, installments: 6,
      firstInstallmentMonth: '2026-07', paidInstallments: 0,
    }];

    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);

    expect(screen.getByTestId('bar-Realizado')).toHaveAttribute('data-stack-id', '');
    expect(screen.getByTestId('bar-Contas futuras')).toHaveAttribute('data-stack-id', '');
    expect(screen.getByTestId('bar-Parcelas')).toHaveAttribute('data-stack-id', '');
    expect(screen.getByText(/são estados diferentes e podem conter itens ainda não reconciliados/i)).toBeInTheDocument();
  });
});

describe('Dashboard 2.0 layout', () => {
  it('uses approved labels, removes duplicate hero rows, and reads reserves from settings', () => {
    const state = emptyState();
    state.settings.monthlySavingGoal = 725;
    state.settings.emergencyContribution = 125;
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);

    expect(screen.getByText('Disponível previsto ao fim do mês')).toBeInTheDocument();
    expect(screen.getByText('Saldo acumulado')).toBeInTheDocument();
    expect(screen.getByText('Entradas')).toBeInTheDocument();
    expect(screen.getByText('Saídas')).toBeInTheDocument();
    expect(screen.getByText('Economia planejada')).toBeInTheDocument();
    expect(screen.getByText('Reserva de emergência')).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Resumo do mês' });
    const primary = summary.querySelector('.dash-primary');
    expect(primary).not.toHaveTextContent('Receitas');
    expect(primary).not.toHaveTextContent('Gastos');
    expect(primary).toHaveTextContent(/R\$\s*725,00/);
    expect(primary).toHaveTextContent(/R\$\s*125,00/);
  });

  it('renders an accessible budget progress image and a negative status', () => {
    const state = emptyState();
    state.settings.selectedMonth = '2026-07';
    state.budgets = [{ id: 'food-budget', month: '2026-07', category: 'Alimentação', monthlyBudget: 100 }];
    state.transactions = [{
      id: 'food-expense', date: '2026-07-08', description: 'Compra', type: 'expense', category: 'Alimentação',
      amount: 125, paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true,
    }];
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);

    expect(screen.getAllByText('Passou')).toHaveLength(2);
    expect(screen.getAllByRole('img', { name: /Alimentação: R\$\s*125,00 gastos de R\$\s*100,00 de limite/ })).toHaveLength(2);
  });
});

describe('Dashboard personalized greeting', () => {
  it.each([
    { displayName: 'Ana Teste', email: 'ana@exemplo.test', greeting: 'Olá, Ana Teste 👋' },
    { displayName: '   ', email: 'bruno@exemplo.test', greeting: 'Olá, bruno 👋' },
    { displayName: '', email: null, greeting: 'Olá, bem-vindo 👋' },
  ])('renders "$greeting" from the available fictional profile fields', ({ displayName, email, greeting }) => {
    render(<Dashboard state={emptyState()} month="2026-07" displayName={displayName} email={email} />);

    const welcome = screen.getByText(greeting);
    expect(welcome).toBeInTheDocument();
    expect(welcome.closest('.mobile-hidden')).not.toBeNull();
  });
});

describe('Dashboard upcoming bills alert', () => {
  function isoInDays(days: number) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function bill(id: string, description: string, dueInDays: number, paid: boolean, amount = 100) {
    return {
      id, dueDate: isoInDays(dueInDays), description, category: 'Casa',
      amount, recurring: false, frequency: 'Única' as const, priority: 'Alta' as const, paid,
    };
  }

  function renderDashboard(bills: ReturnType<typeof bill>[]) {
    const state = emptyState();
    state.bills = bills;
    render(<Dashboard state={state} month={isoInDays(0).slice(0, 7)} displayName="Teste" email={null} />);
  }

  it('shows pending bills due today and within 7 days at the top', () => {
    renderDashboard([
      bill('today', 'Conta de hoje', 0, false, 50),
      bill('soon', 'Conta da semana', 7, false, 80),
    ]);

    const alert = screen.getByRole('alert', { name: 'Contas a vencer nos próximos 7 dias' });
    expect(alert).toHaveTextContent('2 contas vencem nos próximos 7 dias');
    expect(alert).toHaveTextContent('Conta de hoje');
    expect(alert).toHaveTextContent('Conta da semana');
    expect(alert).toHaveTextContent(/R\$\s*130,00/);
  });

  it('does not show bills that are already paid', () => {
    renderDashboard([bill('paid', 'Conta paga', 2, true)]);

    expect(screen.queryByRole('alert', { name: 'Contas a vencer nos próximos 7 dias' })).not.toBeInTheDocument();
  });

  it('does not show bills due after 7 days', () => {
    renderDashboard([bill('later', 'Conta distante', 8, false)]);

    expect(screen.queryByRole('alert', { name: 'Contas a vencer nos próximos 7 dias' })).not.toBeInTheDocument();
  });

  it('shows no alert when there are no bills in the period', () => {
    renderDashboard([]);

    expect(screen.queryByRole('alert', { name: 'Contas a vencer nos próximos 7 dias' })).not.toBeInTheDocument();
  });
});

describe('Dashboard month comparison', () => {
  const expense = (id: string, date: string, category: string, amount: number) => ({
    id, date, description: id, type: 'expense' as const, category, amount,
    paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true
  });

  it('shows total and category variation against the previous month', () => {
    const state = emptyState();
    state.transactions = [
      expense('a', '2026-07-05', 'Mercado', 300),
      expense('b', '2026-06-05', 'Mercado', 100),
      expense('c', '2026-06-06', 'Transporte', 80)
    ];
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);
    expect(screen.getByText('Comparado ao mês anterior')).toBeInTheDocument();
    expect(screen.getByText(/a mais/)).toHaveTextContent(/R\$\s*120,00 a mais/);
    expect(screen.getByText(/Total do mês:/)).toHaveTextContent(/R\$\s*300,00/);
    expect(screen.getByText(/Mês anterior:/)).toHaveTextContent(/R\$\s*180,00/);
    expect(screen.getByText(/\+R\$\s*200,00/)).toBeInTheDocument();
    expect(screen.getByText(/-R\$\s*80,00/)).toBeInTheDocument();
  });

  it('shows an honest empty state when the previous month has no expenses', () => {
    const state = emptyState();
    state.transactions = [expense('a', '2026-07-05', 'Mercado', 300)];
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);
    expect(screen.getByText(/Sem gastos lançados em junho de 2026 para comparar/)).toBeInTheDocument();
    expect(screen.queryByText(/a mais/)).not.toBeInTheDocument();
  });
});

describe('Dashboard budget alert', () => {
  it('shows a visible alert when a category passes 80 percent of its budget', () => {
    const state = emptyState();
    state.budgets = [
      { id: 'food', month: '2026-07', category: 'Alimentação', monthlyBudget: 100 },
      { id: 'home', month: '2026-07', category: 'Casa', monthlyBudget: 100 }
    ];
    state.transactions = [
      { id: 'a', date: '2026-07-08', description: 'Mercado', type: 'expense', category: 'Alimentação', amount: 90, paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true },
      { id: 'b', date: '2026-07-09', description: 'Conta', type: 'expense', category: 'Casa', amount: 50, paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true }
    ];
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);
    const alert = screen.getByRole('alert', { name: 'Categorias perto do limite do orçamento' });
    expect(alert).toHaveTextContent('1 categoria já passou de 80% do orçamento do mês');
    expect(alert).toHaveTextContent(/Alimentação · 90% do orçamento/);
    expect(alert).toHaveTextContent(/restam R\$\s*10,00/);
    expect(alert).not.toHaveTextContent('Casa');
  });

  it('hides the alert when no category reaches the threshold', () => {
    const state = emptyState();
    state.budgets = [{ id: 'food', month: '2026-07', category: 'Alimentação', monthlyBudget: 100 }];
    state.transactions = [
      { id: 'a', date: '2026-07-08', description: 'Mercado', type: 'expense', category: 'Alimentação', amount: 50, paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true }
    ];
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);
    expect(screen.queryByRole('alert', { name: 'Categorias perto do limite do orçamento' })).not.toBeInTheDocument();
  });
});

describe('Dashboard month end projection', () => {
  it('shows the projected month total against the total budget', () => {
    const state = emptyState();
    state.budgets = [{ id: 'food', month: '2026-07', category: 'Alimentação', monthlyBudget: 100 }];
    state.transactions = [
      { id: 'a', date: '2026-07-08', description: 'Mercado', type: 'expense', category: 'Alimentação', amount: 90, paymentMethod: 'Pix', accountOrCard: 'Conta', essential: true, paid: true }
    ];
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);
    expect(screen.getByText('Projeção de fechamento do mês')).toBeInTheDocument();
    expect(screen.getByText(/No ritmo atual, você fecha o mês gastando/)).toBeInTheDocument();
    expect(screen.getByText(/Orçamento total do mês:/)).toHaveTextContent(/R\$\s*100,00/);
  });

  it('says when there is no budget to compare', () => {
    const state = emptyState();
    render(<Dashboard state={state} month="2026-07" displayName="Teste" email={null} />);
    expect(screen.getByText(/Sem orçamento de categorias neste mês para comparar/)).toBeInTheDocument();
  });
});
