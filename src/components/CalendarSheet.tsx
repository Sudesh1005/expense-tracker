import { useEffect, useMemo, useState } from 'react';
import type { Expense } from '../db/localDb';
import { useCategoryMap, useMonthExpenses } from '../hooks/useData';
import { currentMonth, dateLabel, daysInMonth, formatMoney, formatMoneyShort, monthLabel, shiftMonth, todayISO } from '../lib/format';
import { ExpenseRow } from './ExpenseRow';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Month calendar showing how much was spent on each day. Tap a day to see its expenses. */
export function CalendarSheet({
  initialMonth,
  onClose,
  onEdit,
}: {
  initialMonth: string;
  onClose: () => void;
  onEdit: (e: Expense) => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [selected, setSelected] = useState<string | null>(null);
  const expenses = useMonthExpenses(month);
  const catMap = useCategoryMap();
  const today = todayISO();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of expenses) m.set(e.date, (m.get(e.date) ?? 0) + e.amount);
    return m;
  }, [expenses]);
  const max = Math.max(0, ...byDay.values());
  const total = expenses.reduce((s, e) => s + e.amount, 0);

  const [y, mo] = month.split('-').map(Number);
  const leading = new Date(y, mo - 1, 1).getDay();
  const days = daysInMonth(month);
  const cells: (string | null)[] = [
    ...Array<null>(leading).fill(null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];

  const dayExpenses = selected
    ? expenses.filter((e) => e.date === selected).sort((a, b) => b.createdAt - a.createdAt)
    : [];

  const changeMonth = (delta: number) => {
    setMonth((m) => shiftMonth(m, delta));
    setSelected(null);
  };

  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="sheet calendar-sheet" role="dialog" aria-modal="true" aria-label="Spending calendar" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div className="month-picker compact">
            <button className="icon-btn" aria-label="Previous month" onClick={() => changeMonth(-1)}>
              ‹
            </button>
            <span>{monthLabel(month)}</span>
            <button className="icon-btn" aria-label="Next month" disabled={month >= currentMonth()} onClick={() => changeMonth(1)}>
              ›
            </button>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="muted small">
          Total <strong className="cal-total">{formatMoney(total)}</strong>
        </div>

        <div className="cal-grid" role="grid">
          {WEEKDAYS.map((w) => (
            <div key={w} className="cal-weekday">
              {w}
            </div>
          ))}
          {cells.map((date, i) => {
            if (!date) return <div key={'b' + i} />;
            const spent = byDay.get(date) ?? 0;
            const future = date > today;
            const level = spent > 0 && max > 0 ? 14 + Math.round((spent / max) * 46) : 0;
            return (
              <button
                key={date}
                className={
                  'cal-day' + (date === today ? ' today' : '') + (date === selected ? ' selected' : '') + (future ? ' future' : '')
                }
                style={level ? { background: `color-mix(in srgb, var(--primary) ${level}%, var(--card))` } : undefined}
                disabled={future}
                onClick={() => setSelected(date === selected ? null : date)}
                aria-label={`${dateLabel(date)}: ${formatMoney(spent)}`}
              >
                <span className="cal-num">{Number(date.slice(8))}</span>
                {spent > 0 && <span className="cal-amt">{formatMoneyShort(spent)}</span>}
              </button>
            );
          })}
        </div>

        {selected && (
          <div className="cal-detail">
            <div className="card-head">
              <strong>{dateLabel(selected)}</strong>
              <span className="muted">{formatMoney(byDay.get(selected) ?? 0)}</span>
            </div>
            {dayExpenses.length === 0 ? (
              <p className="muted small">No expenses on this day.</p>
            ) : (
              <div className="cal-list">
                {dayExpenses.map((e) => (
                  <ExpenseRow key={e.id} expense={e} category={catMap.get(e.categoryId)} showDate={false} onClick={() => onEdit(e)} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
