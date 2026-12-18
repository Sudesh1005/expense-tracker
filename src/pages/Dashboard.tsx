import { useState } from 'react';
import { CalendarSheet } from '../components/CalendarSheet';
import { ExpenseRow } from '../components/ExpenseRow';
import { IncomeRow } from '../components/IncomeRow';
import type { Expense, Income } from '../db/localDb';
import { setBudget } from '../db/repo';
import { useBudget, useCategoryMap, useMonthExpenses, useMonthIncomes } from '../hooks/useData';
import { currentMonth, formatMoney, todayISO } from '../lib/format';

export function Dashboard({
  month,
  onEdit,
  onSeeAll,
  onEditIncome,
  onAddIncome,
}: {
  month: string;
  onEdit: (e: Expense) => void;
  onSeeAll: () => void;
  onEditIncome: (i: Income) => void;
  onAddIncome: () => void;
}) {
  const expenses = useMonthExpenses(month);
  const incomes = useMonthIncomes(month);
  const catMap = useCategoryMap();
  const budget = useBudget(month);
  const [showCalendar, setShowCalendar] = useState(false);

  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const isCurrentMonth = month === currentMonth();
  const today = todayISO();
  const spentToday = expenses.filter((e) => e.date === today).reduce((s, e) => s + e.amount, 0);

  // Expenses and income together, newest first.
  const history = [
    ...expenses.map((e) => ({ kind: 'expense' as const, item: e })),
    ...incomes.map((i) => ({ kind: 'income' as const, item: i })),
  ].sort((a, b) => b.item.date.localeCompare(a.item.date) || b.item.createdAt - a.item.createdAt);
  const recent = history.slice(0, 10);

  return (
    <div className="stack">
      <section className="card hero">
        <div className="hero-top">
          <div className="muted small">Spent this month</div>
          <button className="hero-cal" aria-label="Show spending calendar" title="Spending calendar" onClick={() => setShowCalendar(true)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4.5" width="18" height="16.5" rx="3" />
              <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
              <path d="M7.5 13.5h.01M12 13.5h.01M16.5 13.5h.01M7.5 17h.01M12 17h.01" strokeWidth="2.6" />
            </svg>
          </button>
        </div>
        <div className="hero-amount">{formatMoney(total)}</div>
        <div className="hero-meta">
          <span>
            {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'}
          </span>
          {isCurrentMonth && (
            <span className="hero-today">
              Spent today <strong>{formatMoney(spentToday)}</strong>
            </span>
          )}
        </div>
      </section>

      {showCalendar && <CalendarSheet initialMonth={month} onClose={() => setShowCalendar(false)} onEdit={onEdit} onEditIncome={onEditIncome} />}

      <IncomeCard incomes={incomes} spent={total} onAdd={onAddIncome} />

      <BudgetCard month={month} budget={budget} total={total} />

      <section className="card flush">
        <div className="card-head">
          <h3>History</h3>
          {history.length > 10 && (
            <button className="link" onClick={onSeeAll}>
              See all
            </button>
          )}
        </div>
        {recent.length === 0 && <p className="muted pad">Nothing added this month. Tap + to add.</p>}
        {recent.map((h) =>
          h.kind === 'income' ? (
            <IncomeRow key={h.item.id} income={h.item} onClick={() => onEditIncome(h.item)} />
          ) : (
            <ExpenseRow
              key={h.item.id}
              expense={h.item}
              category={catMap.get(h.item.categoryId)}
              signed
              onClick={() => onEdit(h.item)}
            />
          ),
        )}
      </section>
    </div>
  );
}

function IncomeCard({ incomes, spent, onAdd }: { incomes: Income[]; spent: number; onAdd: () => void }) {
  const income = incomes.reduce((s, i) => s + i.amount, 0);
  const balance = income - spent;
  return (
    <section className="card flush">
      <div className="card-head">
        <h3>Income &amp; balance</h3>
        <button className="link" onClick={onAdd}>
          + Add income
        </button>
      </div>
      <div className="money-grid">
        <div>
          <span className="muted small">Income</span>
          <strong className="ok">{formatMoney(income)}</strong>
        </div>
        <div>
          <span className="muted small">Spent</span>
          <strong>{formatMoney(spent)}</strong>
        </div>
        <div>
          <span className="muted small">{balance < 0 ? 'Overspent' : 'Balance'}</span>
          <strong className={balance < 0 ? 'bad' : 'ok'}>{formatMoney(Math.abs(balance))}</strong>
        </div>
      </div>
    </section>
  );
}

function BudgetCard({ month, budget, total }: { month: string; budget: number | null; total: number }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await setBudget(month, Math.round(parseFloat(value) || 0));
    setEditing(false);
  }

  if (editing) {
    return (
      <form className="card budget-form" onSubmit={save}>
        <h3>Monthly budget</h3>
        <div className="row-2">
          <input
            autoFocus
            inputMode="numeric"
            placeholder="e.g. 15000"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ''))}
          />
          <button className="btn primary">Save</button>
        </div>
        <p className="muted small">Leave empty or 0 to remove the budget.</p>
      </form>
    );
  }

  if (budget === null) {
    return (
      <button className="card budget-empty" onClick={() => (setValue(''), setEditing(true))}>
        🎯 Set a budget for this month
      </button>
    );
  }

  const pct = (total / budget) * 100;
  const left = budget - total;
  const level = pct >= 100 ? 'bad' : pct >= 80 ? 'warn' : 'ok';
  return (
    <section className="card">
      <div className="card-head">
        <h3>Budget</h3>
        <button className="link" onClick={() => (setValue(String(budget)), setEditing(true))}>
          Edit
        </button>
      </div>
      <div className={`progress big ${level}`}>
        <div style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="budget-meta">
        <span>
          {formatMoney(total)} of {formatMoney(budget)}
        </span>
        <span className={level}>{left >= 0 ? `${formatMoney(left)} left` : `${formatMoney(-left)} over`}</span>
      </div>
      {level !== 'ok' && (
        <p className={`alert ${level}`}>
          {level === 'bad' ? '⚠️ You have gone over this month’s budget.' : '⚠️ You have used 80% of your budget.'}
        </p>
      )}
    </section>
  );
}
