import { useEffect, useRef, useState } from 'react';
import type { Expense } from '../db/localDb';
import { deleteExpense, saveExpense } from '../db/repo';
import { useCategories, useCategoryMap } from '../hooks/useData';
import { errMsg } from '../lib/errors';
import { todayISO } from '../lib/format';

export function ExpenseSheet({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const categories = useCategories();
  const catMap = useCategoryMap();
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? '');
  const [date, setDate] = useState(expense?.date ?? todayISO());
  const [error, setError] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);

  // An expense being edited may point at a category that was deleted since; keep it selectable.
  const editingDeletedCat =
    expense && !categories.some((c) => c.id === expense.categoryId) ? catMap.get(expense.categoryId) : undefined;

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
    if (!categoryId) return setError('Select a category.');
    if (!date) return setError('Pick a date.');
    try {
      // The note field is no longer shown; an existing note is kept as it is.
      await saveExpense({ id: expense?.id, amount: amt, categoryId, note: expense?.note ?? '', date });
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
    <div className="backdrop top" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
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
            onChange={(e) => {
              setAmount(e.target.value.replace(/[^0-9.]/g, ''));
              setError('');
            }}
            aria-label="Amount"
          />
        </label>

        <div className="row-2">
          <label className="field">
            <span className="field-label">Category</span>
            <select
              className={categoryId ? '' : 'placeholder'}
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setError('');
              }}
            >
              <option value="" disabled>
                Select category
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
              {editingDeletedCat && (
                <option value={editingDeletedCat.id}>
                  {editingDeletedCat.icon} {editingDeletedCat.name} (deleted)
                </option>
              )}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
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
