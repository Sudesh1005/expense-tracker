import type { Category, Expense } from '../db/localDb';
import { dateLabel, formatMoney } from '../lib/format';

const FALLBACK: Pick<Category, 'name' | 'icon' | 'color'> = { name: 'Uncategorized', icon: '📦', color: '#64748b' };

export function ExpenseRow({
  expense,
  category,
  showDate = true,
  signed = false,
  onClick,
}: {
  expense: Expense;
  category?: Category;
  showDate?: boolean;
  /** Show the amount as "−₹…" in red (used where expenses and income are listed together). */
  signed?: boolean;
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
        {/* Title is the note when there is one, else the category; avoid repeating the category below it. */}
        {(expense.note || showDate) && (
          <span className="muted small">
            {[expense.note ? cat.name : null, showDate ? dateLabel(expense.date) : null].filter(Boolean).join(' · ')}
          </span>
        )}
      </span>
      <span className={'expense-amount' + (signed ? ' expense-signed' : '')}>
        {signed ? '−' : ''}
        {formatMoney(expense.amount)}
      </span>
    </button>
  );
}
