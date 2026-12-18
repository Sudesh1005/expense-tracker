import { notifyExpenseAdded } from '../reminders/reminders';
import { markLocalChange } from '../sync/syncEngine';
import { db, type Expense, type Income } from './localDb';

const uid = () => crypto.randomUUID();

export async function saveExpense(input: {
  id?: string;
  amount: number;
  categoryId: string;
  note: string;
  date: string;
}): Promise<void> {
  const now = Date.now();
  const existing = input.id ? await db.expenses.get(input.id) : undefined;
  const record: Expense = {
    id: existing?.id ?? uid(),
    createdAt: existing?.createdAt ?? now,
    amount: input.amount,
    categoryId: input.categoryId,
    note: input.note.trim(),
    date: input.date,
    updatedAt: now,
    deleted: false,
  };
  await db.expenses.put(record);
  await markLocalChange();
  if (!existing) notifyExpenseAdded();
}

export async function deleteExpense(id: string): Promise<void> {
  await db.expenses.update(id, { deleted: true, updatedAt: Date.now() });
  await markLocalChange();
}

export async function saveIncome(input: {
  id?: string;
  amount: number;
  source: string;
  note: string;
  date: string;
}): Promise<void> {
  const now = Date.now();
  const existing = input.id ? await db.incomes.get(input.id) : undefined;
  const record: Income = {
    id: existing?.id ?? uid(),
    createdAt: existing?.createdAt ?? now,
    amount: input.amount,
    source: input.source,
    note: input.note.trim(),
    date: input.date,
    updatedAt: now,
    deleted: false,
  };
  await db.incomes.put(record);
  await markLocalChange();
}

export async function deleteIncome(id: string): Promise<void> {
  await db.incomes.update(id, { deleted: true, updatedAt: Date.now() });
  await markLocalChange();
}

export async function saveCategory(input: { id?: string; name: string; icon: string; color: string }) {
  await db.categories.put({
    id: input.id ?? uid(),
    name: input.name.trim(),
    icon: input.icon.trim() || '📦',
    color: input.color,
    updatedAt: Date.now(),
    deleted: false,
  });
  await markLocalChange();
}

export async function deleteCategory(id: string): Promise<void> {
  await db.categories.update(id, { deleted: true, updatedAt: Date.now() });
  await markLocalChange();
}

/** limit <= 0 removes the budget for that month. */
export async function setBudget(month: string, limit: number): Promise<void> {
  await db.budgets.put({ id: month, limit: Math.max(0, limit), updatedAt: Date.now(), deleted: limit <= 0 });
  await markLocalChange();
}
