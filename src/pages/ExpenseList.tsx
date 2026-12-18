import { useMemo, useState } from 'react';
import { ExpenseRow } from '../components/ExpenseRow';
import { IncomeRow } from '../components/IncomeRow';
import { INCOME_SOURCES, incomeSource, type Expense, type Income } from '../db/localDb';
import { useCategories, useCategoryMap, useMonthExpenses, useMonthIncomes } from '../hooks/useData';
import { dateLabel, formatMoney } from '../lib/format';

type Kind = 'all' | 'expense' | 'income';
type Entry = { kind: 'expense'; item: Expense } | { kind: 'income'; item: Income };

const KINDS: [Kind, string][] = [
  ['all', 'All'],
  ['expense', 'Expenses'],
  ['income', 'Income'],
];

/** History tab: the month's expenses and income, grouped by day, with filters. */
export function ExpenseList({
  month,
  onEdit,
  onEditIncome,
}: {
  month: string;
  onEdit: (e: Expense) => void;
  onEditIncome: (i: Income) => void;
}) {
  const expenses = useMonthExpenses(month);
  const incomes = useMonthIncomes(month);
  const categories = useCategories();
  const catMap = useCategoryMap();
  const [kind, setKind] = useState<Kind>('all');
  const [query, setQuery] = useState('');
  // "c:<categoryId>" for an expense category, "s:<sourceId>" for an income source.
  const [group, setGroup] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const entries: Entry[] = [
      ...(kind === 'income' ? [] : expenses.map((item) => ({ kind: 'expense' as const, item }))),
      ...(kind === 'expense' ? [] : incomes.map((item) => ({ kind: 'income' as const, item }))),
    ];
    const filtered = entries
      .filter((e) => {
        if (!group) return true;
        return e.kind === 'expense' ? group === 'c:' + e.item.categoryId : group === 's:' + e.item.source;
      })
      .filter((e) => {
        if (!q) return true;
        const name = e.kind === 'expense' ? catMap.get(e.item.categoryId)?.name : incomeSource(e.item.source).name;
        return e.item.note.toLowerCase().includes(q) || (name ?? '').toLowerCase().includes(q);
      })
      .sort((a, b) => b.item.date.localeCompare(a.item.date) || b.item.createdAt - a.item.createdAt);
    const map = new Map<string, Entry[]>();
    for (const e of filtered) map.set(e.item.date, [...(map.get(e.item.date) ?? []), e]);
    return [...map.entries()];
  }, [expenses, incomes, kind, query, group, catMap]);

  const sums = (list: Entry[]) => ({
    spent: list.reduce((s, e) => s + (e.kind === 'expense' ? e.item.amount : 0), 0),
    earned: list.reduce((s, e) => s + (e.kind === 'income' ? e.item.amount : 0), 0),
  });
  const shown = sums(groups.flatMap(([, list]) => list));

  function changeKind(k: Kind) {
    setKind(k);
    // A category only applies to expenses and a source only to income.
    if ((k === 'income' && group.startsWith('c:')) || (k === 'expense' && group.startsWith('s:'))) setGroup('');
  }

  const empty = { all: 'Nothing found.', expense: 'No expenses found.', income: 'No income found.' }[kind];

  return (
    <div className="stack">
      <div className="seg history-seg" role="tablist" aria-label="Show">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            className={kind === k ? `active ${k}` : ''}
            onClick={() => changeKind(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="filters">
        <input type="search" placeholder="Search notes or names" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Filter by category or source">
          <option value="">{kind === 'income' ? 'All sources' : kind === 'expense' ? 'All categories' : 'All'}</option>
          {kind !== 'income' && (
            <optgroup label="Expense categories">
              {categories.map((c) => (
                <option key={c.id} value={'c:' + c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </optgroup>
          )}
          {kind !== 'expense' && (
            <optgroup label="Income sources">
              {INCOME_SOURCES.map((s) => (
                <option key={s.id} value={'s:' + s.id}>
                  {s.icon} {s.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      <div className="small total-line history-totals">
        {kind !== 'expense' && (
          <span className="muted">
            Income <strong className="inc">+{formatMoney(shown.earned)}</strong>
          </span>
        )}
        {kind !== 'income' && (
          <span className="muted">
            Spent <strong className="exp">−{formatMoney(shown.spent)}</strong>
          </span>
        )}
      </div>

      {groups.length === 0 && <p className="muted center pad">{empty}</p>}
      {groups.map(([date, list]) => {
        const day = sums(list);
        return (
          <section key={date} className="card flush themed">
            <div className="card-head day-head">
              <span>{dateLabel(date)}</span>
              <span className="day-sums">
                {day.earned > 0 && <span className="inc">+{formatMoney(day.earned)}</span>}
                {day.spent > 0 && <span className="exp">−{formatMoney(day.spent)}</span>}
              </span>
            </div>
            {list.map((e) =>
              e.kind === 'income' ? (
                <IncomeRow key={e.item.id} income={e.item} showDate={false} onClick={() => onEditIncome(e.item)} />
              ) : (
                <ExpenseRow
                  key={e.item.id}
                  expense={e.item}
                  category={catMap.get(e.item.categoryId)}
                  showDate={false}
                  signed
                  onClick={() => onEdit(e.item)}
                />
              ),
            )}
          </section>
        );
      })}
    </div>
  );
}
