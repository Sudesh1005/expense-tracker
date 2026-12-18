import { incomeSource, type Income } from '../db/localDb';
import { dateLabel, formatMoney } from '../lib/format';

export function IncomeRow({ income, onClick }: { income: Income; onClick: () => void }) {
  const src = incomeSource(income.source);
  return (
    <button className="expense-row" onClick={onClick}>
      <span className="cat-bubble income-bubble">{src.icon}</span>
      <span className="expense-main">
        <span className="expense-title">{income.note || src.name}</span>
        <span className="muted small">
          {[income.note ? src.name : null, dateLabel(income.date)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="expense-amount income-amount">+{formatMoney(income.amount)}</span>
    </button>
  );
}
