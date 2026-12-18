import { useState } from 'react';
import { ExpenseRow } from '../components/ExpenseRow';
import type { Expense } from '../db/localDb';
import { setBudget } from '../db/repo';
import { useBudget, useCategoryMap, useMonthExpenses } from '../hooks/useData';
import { currentMonth, daysInMonth, formatMoney, todayISO } from '../lib/format';

export function Dashboard({
  month,
  onEdit,
  onSeeAll,
}: {
  month: string;
  onEdit: (e: Expense) => void;
  onSeeAll: () => void;
}) {
  const expenses = useMonthExpenses(month);
  const catMap = useCategoryMap();
  const budget = useBudget(month);

  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const daysSoFar = month === currentMonth() ? Number(todayISO().slice(8)) : daysInMonth(month);
  const avg = total / Math.max(1, daysSoFar);

  const byCat = new Map<string, number>();
  for (const e of expenses) byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + e.amount);
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  const recent = [...expenses]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 5);

  return (
    <div className="stack">
      <section className="card hero">
        <div className="muted small">Spent this month</div>
        <div className="hero-amount">{formatMoney(total)}</div>
        <div className="hero-meta">
          <span>{expenses.length} expenses</span>
          <span>~{formatMoney(avg)}/day</span>
        </div>
      </section>

      <BudgetCard month={month} budget={budget} total={total} />

      <section className="card">
        <h3>Top categories</h3>
        {top.length === 0 && <p className="muted">No expenses yet. Tap + to add one.</p>}
        {top.map(([id, amt]) => {
          const c = catMap.get(id);
          return (
            <div key={id} className="cat-bar">
              <div className="cat-bar-head">
                <span>
                  {c?.icon ?? '📦'} {c?.name ?? 'Uncategorized'}
                </span>
                <span>{formatMoney(amt)}</span>
              </div>
              <div className="progress">
                <div style={{ width: `${(amt / total) * 100}%`, background: c?.color ?? '#64748b' }} />
              </div>
            </div>
          );
        })}
      </section>

      <section className="card flush">
        <div className="card-head">
          <h3>Recent</h3>
          {expenses.length > 5 && (
            <button className="link" onClick={onSeeAll}>
              See all
            </button>
          )}
        </div>
        {recent.length === 0 && <p className="muted pad">Nothing here yet.</p>}
        {recent.map((e) => (
          <ExpenseRow key={e.id} expense={e} category={catMap.get(e.categoryId)} onClick={() => onEdit(e)} />
        ))}
      </section>
    </div>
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
