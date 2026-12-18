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

export interface Income extends Synced {
  amount: number;
  source: string; // id from INCOME_SOURCES
  note: string;
  date: string; // YYYY-MM-DD (local date)
  createdAt: number;
}

export const INCOME_SOURCES = [
  { id: 'salary', name: 'Salary', icon: '💼' },
  { id: 'business', name: 'Business', icon: '🏪' },
  { id: 'freelance', name: 'Freelance', icon: '💻' },
  { id: 'rent', name: 'Rent received', icon: '🏠' },
  { id: 'interest', name: 'Interest', icon: '🏦' },
  { id: 'gift', name: 'Gift', icon: '🎁' },
  { id: 'refund', name: 'Refund', icon: '↩️' },
  { id: 'other', name: 'Other income', icon: '💰' },
] as const;

export const incomeSource = (id: string) => INCOME_SOURCES.find((s) => s.id === id) ?? INCOME_SOURCES[INCOME_SOURCES.length - 1];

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
  incomes!: Table<Income, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('expense-tracker');
    this.version(1).stores({
      expenses: 'id, date, categoryId',
      categories: 'id',
      budgets: 'id',
      meta: 'key',
    });
    this.version(2).stores({ incomes: 'id, date' });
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

/** Clears expenses, incomes, categories and budgets (keeps meta such as the signed-in user and Drive file id). */
export async function clearRecords(): Promise<void> {
  await db.transaction('rw', [db.expenses, db.incomes, db.categories, db.budgets], async () => {
    await Promise.all([db.expenses.clear(), db.incomes.clear(), db.categories.clear(), db.budgets.clear()]);
  });
}

export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}
