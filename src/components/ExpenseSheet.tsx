import { useEffect, useRef, useState } from 'react';
import { INCOME_SOURCES, type Expense, type Income } from '../db/localDb';
import { deleteExpense, deleteIncome, saveExpense, saveIncome } from '../db/repo';
import { useCategories, useCategoryMap } from '../hooks/useData';
import { errMsg } from '../lib/errors';
import { todayISO } from '../lib/format';

export type EntryKind = 'expense' | 'income';

/** Add or edit an expense or an income. A new entry can switch between the two. */
export function ExpenseSheet({
  expense,
  income = null,
  kind: initialKind = 'expense',
  onClose,
}: {
  expense: Expense | null;
  income?: Income | null;
  kind?: EntryKind;
  onClose: () => void;
}) {
  const categories = useCategories();
  const catMap = useCategoryMap();
  const editing = expense ?? income;
  const [kind, setKind] = useState<EntryKind>(income ? 'income' : expense ? 'expense' : initialKind);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? '');
  const [source, setSource] = useState(income?.source ?? '');
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const isIncome = kind === 'income';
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
    if (isIncome ? !source : !categoryId) return setError(isIncome ? 'Select a source.' : 'Select a category.');
    if (!date) return setError('Pick a date.');
    try {
      // The note field is not shown; an existing note is kept as it is.
      if (isIncome) await saveIncome({ id: income?.id, amount: amt, source, note: income?.note ?? '', date });
      else await saveExpense({ id: expense?.id, amount: amt, categoryId, note: expense?.note ?? '', date });
      onClose();
    } catch (err) {
      setError(errMsg(err));
    }
  }

  async function remove() {
    if (income) {
      if (!confirm('Delete this income?')) return;
      await deleteIncome(income.id);
    } else if (expense) {
      if (!confirm('Delete this expense?')) return;
      await deleteExpense(expense.id);
    }
    onClose();
  }

  const title = editing ? (isIncome ? 'Edit income' : 'Edit expense') : isIncome ? 'Add income' : 'Add expense';

  return (
    <div className="backdrop top" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>

        {!editing && (
          <div className="seg" role="tablist" aria-label="Entry type">
            {(['expense', 'income'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                className={kind === k ? `active ${k}` : ''}
                onClick={() => {
                  setKind(k);
                  setError('');
                  amountRef.current?.focus();
                }}
              >
                {k === 'expense' ? 'Expense' : 'Income'}
              </button>
            ))}
          </div>
        )}

        <label className={`amount-field${isIncome ? ' income' : ''}`}>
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
          {isIncome ? (
            <label className="field">
              <span className="field-label">Source</span>
              <select
                className={source ? '' : 'placeholder'}
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setError('');
                }}
              >
                <option value="" disabled>
                  Select source
                </option>
                {INCOME_SOURCES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.icon} {s.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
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
          )}
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        {error && <p className="error">{error}</p>}

        <div className="sheet-actions">
          {editing && (
            <button type="button" className="btn danger-outline" onClick={remove}>
              Delete
            </button>
          )}
          <button type="submit" className={`btn primary grow${isIncome ? ' income' : ''}`}>
            {editing ? 'Save changes' : isIncome ? 'Add income' : 'Add expense'}
          </button>
        </div>
      </form>
    </div>
  );
}
