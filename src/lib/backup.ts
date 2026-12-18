import { db } from '../db/localDb';

/** Downloads every (non-deleted) expense as CSV: Date,Category,Amount,Note. Returns the file name. */
export async function downloadExpensesCsv(): Promise<{ fileName: string; count: number }> {
  const [expenses, categories] = await Promise.all([db.expenses.toArray(), db.categories.toArray()]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = expenses
    .filter((e) => !e.deleted)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, esc(catName.get(e.categoryId) ?? 'Uncategorized'), e.amount.toFixed(2), esc(e.note)].join(','));
  const csv = ['Date,Category,Amount,Note', ...rows].join('\n');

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
