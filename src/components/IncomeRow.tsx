import { incomeSource, type Income } from '../db/localDb';
import { dateLabel, formatMoney } from '../lib/format';

export function IncomeRow({
  income,
  showDate = true,
  onClick,
}: {
  income: Income;
  showDate?: boolean;
  onClick: () => void;
}) {
  const src = incomeSource(income.source);
  const sub = [income.note ? src.name : null, showDate ? dateLabel(income.date) : null].filter(Boolean).join(' · ');
  return (
    <button className="expense-row" onClick={onClick}>
      <span className="cat-bubble income-bubble">{src.icon}</span>
      <span className="expense-main">
        <span className="expense-title">{income.note || src.name}</span>
        {sub && <span className="muted small">{sub}</span>}
      </span>
      <span className="expense-amount income-amount">+{formatMoney(income.amount)}</span>
    </button>
  );
}
