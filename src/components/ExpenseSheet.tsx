import { useEffect, useRef, useState } from 'react';
import type { Expense } from '../db/localDb';
import { deleteExpense, saveExpense } from '../db/repo';
import { useCategories } from '../hooks/useData';
import { errMsg } from '../lib/errors';
import { todayISO } from '../lib/format';

export function ExpenseSheet({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const categories = useCategories();
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? '');
  const [date, setDate] = useState(expense?.date ?? todayISO());
  const [note, setNote] = useState(expense?.note ?? '');
  const [error, setError] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!categoryId && categories.length) setCategoryId(categories[0].id);
  }, [categories, categoryId]);

  useEffect(() => {
    amountRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const amt = Math.round(parseFloat(amount) * 100) / 100;
    if (!(amt > 0)) return setError('Enter an amount greater than 0.');
    if (!categoryId) return setError('Pick a category.');
    if (!date) return setError('Pick a date.');
    try {
      await saveExpense({ id: expense?.id, amount: amt, categoryId, note, date });
      onClose();
    } catch (err) {
      setError(errMsg(err));
    }
  }

  async function remove() {
    if (!expense || !confirm('Delete this expense?')) return;
    await deleteExpense(expense.id);
    onClose();
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-head">
          <h2>{expense ? 'Edit expense' : 'Add expense'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>

        <label className="amount-field">
          <span>₹</span>
          <input
            ref={amountRef}
            inputMode="decimal"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
            aria-label="Amount"
          />
        </label>

        <div className="field-label">Category</div>
        <div className="chip-grid">
          {categories.map((c) => (
            <button
              type="button"
              key={c.id}
              className={'chip' + (c.id === categoryId ? ' active' : '')}
              style={c.id === categoryId ? { borderColor: c.color, background: c.color + '1f' } : undefined}
              onClick={() => setCategoryId(c.id)}
            >
              <span>{c.icon}</span> {c.name}
            </button>
          ))}
        </div>

        <div className="row-2">
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Note</span>
            <input placeholder="Optional" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>

        {error && <p className="error">{error}</p>}

        <div className="sheet-actions">
          {expense && (
            <button type="button" className="btn danger-outline" onClick={remove}>
              Delete
            </button>
          )}
          <button type="submit" className="btn primary grow">
            {expense ? 'Save changes' : 'Add expense'}
          </button>
        </div>
      </form>
    </div>
  );
}
