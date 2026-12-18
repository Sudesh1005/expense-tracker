import Dexie, { type Table } from 'dexie';

/** Every synced record carries updatedAt + deleted so devices can merge (latest change wins). */
interface Synced {
  id: string;
  updatedAt: number;
  deleted: boolean;
}

export interface Expense extends Synced {
  amount: number;
  categoryId: string;
  note: string;
  date: string; // YYYY-MM-DD (local date)
  createdAt: number;
}

export interface Category extends Synced {
  name: string;
  icon: string;
  color: string;
}

export interface Budget extends Synced {
  // id === month (YYYY-MM)
  limit: number;
}

interface MetaRow {
  key: string;
  value: unknown;
}

class ExpenseDB extends Dexie {
  expenses!: Table<Expense, string>;
  categories!: Table<Category, string>;
  budgets!: Table<Budget, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('expense-tracker');
    this.version(1).stores({
      expenses: 'id, date, categoryId',
      categories: 'id',
      budgets: 'id',
      meta: 'key',
    });
  }
}

export const db = new ExpenseDB();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

// Fixed ids so two devices seeding defaults never create duplicates.
// updatedAt = 0 so anything already in Drive always wins over a fresh seed.
const DEFAULT_CATEGORIES: Pick<Category, 'id' | 'name' | 'icon' | 'color'>[] = [
  { id: 'cat-food', name: 'Food', icon: '🍔', color: '#f97316' },
  { id: 'cat-groceries', name: 'Groceries', icon: '🛒', color: '#22c55e' },
  { id: 'cat-transport', name: 'Transport', icon: '🚌', color: '#3b82f6' },
  { id: 'cat-shopping', name: 'Shopping', icon: '🛍️', color: '#ec4899' },
  { id: 'cat-bills', name: 'Bills', icon: '💡', color: '#eab308' },
  { id: 'cat-rent', name: 'Rent', icon: '🏠', color: '#8b5cf6' },
  { id: 'cat-health', name: 'Health', icon: '💊', color: '#ef4444' },
  { id: 'cat-entertainment', name: 'Entertainment', icon: '🎬', color: '#06b6d4' },
  { id: 'cat-education', name: 'Education', icon: '📚', color: '#14b8a6' },
  { id: 'cat-other', name: 'Other', icon: '📦', color: '#64748b' },
];

export const defaultCategories = (): Category[] =>
  DEFAULT_CATEGORIES.map((c) => ({ ...c, updatedAt: 0, deleted: false }));

export async function seedDefaultsIfEmpty(): Promise<void> {
  if ((await db.categories.count()) > 0) return;
  await db.categories.bulkPut(defaultCategories());
}

/** Clears expenses, categories and budgets (keeps meta such as the signed-in user and Drive file id). */
export async function clearRecords(): Promise<void> {
  await db.transaction('rw', db.expenses, db.categories, db.budgets, async () => {
    await Promise.all([db.expenses.clear(), db.categories.clear(), db.budgets.clear()]);
  });
}

export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}
