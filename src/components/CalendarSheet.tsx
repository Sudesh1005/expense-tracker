import { useEffect, useMemo, useState } from 'react';
import type { Expense, Income } from '../db/localDb';
import { useCategoryMap, useMonthExpenses, useMonthIncomes } from '../hooks/useData';
import { currentMonth, dateLabel, daysInMonth, formatMoney, formatMoneyShort, monthLabel, shiftMonth, todayISO } from '../lib/format';
import { ExpenseRow } from './ExpenseRow';
import { IncomeRow } from './IncomeRow';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const sumByDay = (items: { date: string; amount: number }[]) => {
  const m = new Map<string, number>();
  for (const i of items) m.set(i.date, (m.get(i.date) ?? 0) + i.amount);
  return m;
};

/**
 * Month calendar: each day shows money spent (red) and income received (green).
 * Tap a day to see its entries.
 */
export function CalendarSheet({
  initialMonth,
  onClose,
  onEdit,
  onEditIncome,
}: {
  initialMonth: string;
  onClose: () => void;
  onEdit: (e: Expense) => void;
  onEditIncome: (i: Income) => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [selected, setSelected] = useState<string | null>(null);
  const expenses = useMonthExpenses(month);
  const incomes = useMonthIncomes(month);
  const catMap = useCategoryMap();
  const today = todayISO();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const byDay = useMemo(() => sumByDay(expenses), [expenses]);
  const incomeByDay = useMemo(() => sumByDay(incomes), [incomes]);
  const max = Math.max(0, ...byDay.values());
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const incomeTotal = incomes.reduce((s, i) => s + i.amount, 0);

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
  const dayIncomes = selected
    ? incomes.filter((i) => i.date === selected).sort((a, b) => b.createdAt - a.createdAt)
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
        <div className="cal-totals small">
          <span className="muted">
            Spent <strong className="cal-total exp">{formatMoney(total)}</strong>
          </span>
          <span className="muted">
            Income <strong className="cal-total inc">{formatMoney(incomeTotal)}</strong>
          </span>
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
            const earned = incomeByDay.get(date) ?? 0;
            const future = date > today;
            // Red gets deeper with spending; green marks income. A day with both is split:
            // top half green (income), bottom half red (spent).
            const red = spent > 0 && max > 0 ? `color-mix(in srgb, var(--bad) ${10 + Math.round((spent / max) * 20)}%, var(--card))` : '';
            const green = earned > 0 ? 'color-mix(in srgb, var(--ok) 18%, var(--card))' : '';
            const both = Boolean(red && green);
            const label = [spent > 0 ? `spent ${formatMoney(spent)}` : '', earned > 0 ? `income ${formatMoney(earned)}` : '']
              .filter(Boolean)
              .join(', ');
            return (
              <button
                key={date}
                className={
                  'cal-day' +
                  (both ? ' both' : '') +
                  (date === today ? ' today' : '') +
                  (date === selected ? ' selected' : '') +
                  (future ? ' future' : '')
                }
                style={!both && (red || green) ? { background: red || green } : undefined}
                disabled={future}
                onClick={() => setSelected(date === selected ? null : date)}
                aria-label={`${dateLabel(date)}${label ? ': ' + label : ''}`}
              >
                {both ? (
                  <>
                    <span className="cal-half" style={{ background: green }}>
                      <span className="cal-num">{Number(date.slice(8))}</span>
                      <span className="cal-amt inc">+{formatMoneyShort(earned)}</span>
                    </span>
                    <span className="cal-half" style={{ background: red }}>
                      <span className="cal-amt exp">−{formatMoneyShort(spent)}</span>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="cal-num">{Number(date.slice(8))}</span>
                    {earned > 0 && <span className="cal-amt inc">+{formatMoneyShort(earned)}</span>}
                    {spent > 0 && <span className="cal-amt exp">−{formatMoneyShort(spent)}</span>}
                  </>
                )}
              </button>
            );
          })}
        </div>

        {selected && (
          <div className="cal-detail">
            <div className="card-head">
              <strong>{dateLabel(selected)}</strong>
              <span className="cal-day-totals">
                {dayIncomes.length > 0 && <span className="inc">+{formatMoney(incomeByDay.get(selected) ?? 0)}</span>}
                {dayExpenses.length > 0 && <span className="exp">−{formatMoney(byDay.get(selected) ?? 0)}</span>}
              </span>
            </div>
            {dayExpenses.length + dayIncomes.length === 0 ? (
              <p className="muted small">Nothing added on this day.</p>
            ) : (
              <div className="cal-list">
                {dayIncomes.map((i) => (
                  <IncomeRow key={i.id} income={i} onClick={() => onEditIncome(i)} />
                ))}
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
