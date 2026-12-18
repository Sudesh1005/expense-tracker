import { parseCsv } from '../lib/csv';
import { markLocalChange } from '../sync/syncEngine';
import { db, type Category, type Expense } from './localDb';

export interface ImportRow {
  line: number;
  date: string;
  amount: number;
  categoryName: string;
  note: string;
}

export interface ImportPreview {
  rows: ImportRow[]; // valid, non-duplicate rows that will be imported
  duplicates: number;
  errors: { line: number; message: string }[];
  newCategories: string[];
}

const NEW_CATEGORY_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#e11d48', '#a855f7', '#84cc16', '#f43f5e'];

/** Accepts YYYY-MM-DD, YYYY/MM/DD, DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY (day first, as Excel saves in India). */
function parseDate(raw: string): string | null {
  const v = raw.trim();
  let y: number, m: number, d: number;
  let match = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (match) [y, m, d] = [+match[1], +match[2], +match[3]];
  else if ((match = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) [d, m, y] = [+match[1], +match[2], +match[3]];
  else return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseAmount(raw: string): number | null {
  const n = parseFloat(raw.replace(/[₹,\s]/g, '').replace(/^rs\.?/i, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

const dupKey = (date: string, amount: number, category: string, note: string) =>
  [date, amount.toFixed(2), category.trim().toLowerCase(), note.trim().toLowerCase()].join('|');

export async function previewCsvImport(text: string): Promise<ImportPreview> {
  const table = parseCsv(text);
  if (table.length === 0) throw new Error('The file is empty.');

  const header = table[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const [iDate, iCat, iAmt, iNote] = [col('date'), col('category'), col('amount'), col('note')];
  if (iDate < 0 || iAmt < 0) {
    throw new Error('Could not find "Date" and "Amount" columns. Use the same format as Export CSV: Date,Category,Amount,Note');
  }

  const categories = (await db.categories.toArray()).filter((c) => !c.deleted);
  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
  const catById = new Map((await db.categories.toArray()).map((c) => [c.id, c.name]));

  // Counted, so re-importing the same file skips every row, while two identical rows
  // inside one file (e.g. two ₹20 teas on the same day) are both kept.
  const existingCount = new Map<string, number>();
  for (const e of await db.expenses.toArray()) {
    if (e.deleted) continue;
    const name = catById.get(e.categoryId) ?? 'Other';
    const k = dupKey(e.date, e.amount, name.toLowerCase() === 'uncategorized' ? 'Other' : name, e.note);
    existingCount.set(k, (existingCount.get(k) ?? 0) + 1);
  }

  const preview: ImportPreview = { rows: [], duplicates: 0, errors: [], newCategories: [] };
  const newCats = new Map<string, string>();

  table.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const date = parseDate(r[iDate] ?? '');
    const amount = parseAmount(r[iAmt] ?? '');
    if (!date) return preview.errors.push({ line, message: `Invalid date "${r[iDate] ?? ''}"` });
    if (amount === null) return preview.errors.push({ line, message: `Invalid amount "${r[iAmt] ?? ''}"` });

    let categoryName = (iCat >= 0 ? r[iCat] : '')?.trim() || 'Other';
    if (categoryName.toLowerCase() === 'uncategorized') categoryName = 'Other';
    const note = (iNote >= 0 ? r[iNote] : '')?.trim().slice(0, 120) ?? '';

    const key = dupKey(date, amount, categoryName, note);
    const left = existingCount.get(key) ?? 0;
    if (left > 0) {
      existingCount.set(key, left - 1);
      preview.duplicates++;
      return;
    }

    const existing = catByName.get(categoryName.toLowerCase());
    if (existing) categoryName = existing.name;
    else if (!newCats.has(categoryName.toLowerCase())) newCats.set(categoryName.toLowerCase(), categoryName.slice(0, 30));

    preview.rows.push({ line, date, amount, categoryName, note });
  });

  preview.newCategories = [...newCats.values()];
  return preview;
}

export async function commitCsvImport(preview: ImportPreview): Promise<number> {
  if (preview.rows.length === 0) return 0;
  const now = Date.now();

  await db.transaction('rw', db.categories, db.expenses, async () => {
    const all = (await db.categories.toArray()).filter((c) => !c.deleted);
    const idByName = new Map(all.map((c) => [c.name.toLowerCase(), c.id]));

    const created: Category[] = [];
    preview.newCategories.forEach((name, i) => {
      if (idByName.has(name.toLowerCase())) return;
      const c: Category = {
        id: crypto.randomUUID(),
        name,
        icon: '🏷️',
        color: NEW_CATEGORY_COLORS[i % NEW_CATEGORY_COLORS.length],
        updatedAt: now,
        deleted: false,
      };
      created.push(c);
      idByName.set(name.toLowerCase(), c.id);
    });
    if (created.length) await db.categories.bulkPut(created);

    const expenses: Expense[] = preview.rows.map((r, i) => ({
      id: crypto.randomUUID(),
      amount: r.amount,
      categoryId: idByName.get(r.categoryName.toLowerCase())!,
      note: r.note,
      date: r.date,
      createdAt: now + i,
      updatedAt: now,
      deleted: false,
    }));
    await db.expenses.bulkPut(expenses);
  });

  await markLocalChange();
  return preview.rows.length;
}
