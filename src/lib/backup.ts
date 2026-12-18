import { db, incomeSource } from '../db/localDb';

/**
 * Downloads every (non-deleted) expense and income as CSV: Date,Type,Category,Amount,Note.
 * For income rows, Category is the income source. Returns the file name and row count.
 */
export async function downloadExpensesCsv(): Promise<{ fileName: string; count: number }> {
  const [expenses, incomes, categories] = await Promise.all([
    db.expenses.toArray(),
    db.incomes.toArray(),
    db.categories.toArray(),
  ]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const entries = [
    ...expenses
      .filter((e) => !e.deleted)
      .map((e) => ({ date: e.date, type: 'Expense', name: catName.get(e.categoryId) ?? 'Uncategorized', amount: e.amount, note: e.note })),
    ...incomes
      .filter((i) => !i.deleted)
      .map((i) => ({ date: i.date, type: 'Income', name: incomeSource(i.source).name, amount: i.amount, note: i.note })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const rows = entries.map((r) => [r.date, r.type, esc(r.name), r.amount.toFixed(2), esc(r.note)].join(','));
  const csv = ['Date,Type,Category,Amount,Note', ...rows].join('\n');

  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fileName = `expenses-${stamp}.csv`;
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { fileName, count: rows.length };
}
