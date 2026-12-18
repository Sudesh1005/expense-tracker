import { Bars, Donut, type Slice } from '../components/Charts';
import { useCategoryMap, useExpensesBetween, useMonthExpenses } from '../hooks/useData';
import { daysInMonth, formatMoney, monthLabel, shiftMonth } from '../lib/format';

export function Reports({ month }: { month: string }) {
  const expenses = useMonthExpenses(month);
  const catMap = useCategoryMap();
  const firstMonth = shiftMonth(month, -5);
  const sixMonths = useExpensesBetween(`${firstMonth}-01`, `${month}-31`);

  const total = expenses.reduce((s, e) => s + e.amount, 0);

  const byCat = new Map<string, number>();
  for (const e of expenses) byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + e.amount);
  const slices: Slice[] = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, value]) => {
      const c = catMap.get(id);
      return { label: `${c?.icon ?? '📦'} ${c?.name ?? 'Uncategorized'}`, value, color: c?.color ?? '#64748b' };
    });

  const days = daysInMonth(month);
  const daily = Array.from({ length: days }, (_, i) => ({ label: String(i + 1), value: 0 }));
  for (const e of expenses) daily[Number(e.date.slice(8)) - 1].value += e.amount;

  const trend = Array.from({ length: 6 }, (_, i) => {
    const m = shiftMonth(firstMonth, i);
    return { month: m, label: monthLabel(m, true).split(' ')[0], value: 0 };
  });
  for (const e of sixMonths) {
    const t = trend.find((x) => x.month === e.date.slice(0, 7));
    if (t) t.value += e.amount;
  }

  return (
    <div className="stack">
      <section className="card">
        <h3>By category</h3>
        {total === 0 ? (
          <p className="muted">No expenses this month.</p>
        ) : (
          <div className="donut-wrap">
            <Donut data={slices} total={total} />
            <ul className="legend">
              {slices.map((s) => (
                <li key={s.label}>
                  <span className="swatch" style={{ background: s.color }} />
                  <span className="grow">{s.label}</span>
                  <span className="muted small">{Math.round((s.value / total) * 100)}%</span>
                  <span>{formatMoney(s.value)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card">
        <h3>Daily spending</h3>
        <Bars data={daily} labelEvery={5} />
      </section>

      <section className="card">
        <h3>Last 6 months</h3>
        <Bars data={trend} highlightLast />
        <ul className="legend compact">
          {trend.map((t) => (
            <li key={t.month}>
              <span className="grow">{monthLabel(t.month, true)}</span>
              <span>{formatMoney(t.value)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
