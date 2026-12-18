import type { Category, Expense } from '../db/localDb';
import { dateLabel, formatMoney } from '../lib/format';

const FALLBACK: Pick<Category, 'name' | 'icon' | 'color'> = { name: 'Uncategorized', icon: '📦', color: '#64748b' };

export function ExpenseRow({
  expense,
  category,
  showDate = true,
  onClick,
}: {
  expense: Expense;
  category?: Category;
  showDate?: boolean;
  onClick: () => void;
}) {
  const cat = category ?? FALLBACK;
  return (
    <button className="expense-row" onClick={onClick}>
      <span className="cat-bubble" style={{ background: cat.color + '22', color: cat.color }}>
        {cat.icon}
      </span>
      <span className="expense-main">
        <span className="expense-title">{expense.note || cat.name}</span>
        <span className="muted small">
          {cat.name}
          {showDate && ` · ${dateLabel(expense.date)}`}
        </span>
      </span>
      <span className="expense-amount">{formatMoney(expense.amount)}</span>
    </button>
  );
}
