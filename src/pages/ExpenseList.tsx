import { useMemo, useState } from 'react';
import { ExpenseRow } from '../components/ExpenseRow';
import type { Expense } from '../db/localDb';
import { useCategories, useCategoryMap, useMonthExpenses } from '../hooks/useData';
import { dateLabel, formatMoney } from '../lib/format';

export function ExpenseList({ month, onEdit }: { month: string; onEdit: (e: Expense) => void }) {
  const expenses = useMonthExpenses(month);
  const categories = useCategories();
  const catMap = useCategoryMap();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = expenses
      .filter((e) => !cat || e.categoryId === cat)
      .filter((e) => !q || e.note.toLowerCase().includes(q) || catMap.get(e.categoryId)?.name.toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const map = new Map<string, Expense[]>();
    for (const e of filtered) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return [...map.entries()];
  }, [expenses, query, cat, catMap]);

  const shownTotal = groups.reduce((s, [, list]) => s + list.reduce((t, e) => t + e.amount, 0), 0);

  return (
    <div className="stack">
      <div className="filters">
        <input type="search" placeholder="Search notes or categories" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="muted small total-line">
        Total shown: <strong>{formatMoney(shownTotal)}</strong>
      </div>

      {groups.length === 0 && <p className="muted center pad">No expenses found.</p>}
      {groups.map(([date, list]) => (
        <section key={date} className="card flush">
          <div className="card-head day-head">
            <span>{dateLabel(date)}</span>
            <span className="muted">{formatMoney(list.reduce((s, e) => s + e.amount, 0))}</span>
          </div>
          {list.map((e) => (
            <ExpenseRow key={e.id} expense={e} category={catMap.get(e.categoryId)} showDate={false} onClick={() => onEdit(e)} />
          ))}
        </section>
      ))}
    </div>
  );
}
