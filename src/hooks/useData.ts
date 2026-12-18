import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, type Category } from '../db/localDb';
import { getSyncStatus, subscribeSync, type SyncStatus } from '../sync/syncEngine';

export function useCategories(): Category[] {
  return useLiveQuery(
    async () => (await db.categories.toArray()).filter((c) => !c.deleted).sort((a, b) => a.name.localeCompare(b.name)),
    [],
    [],
  );
}

/** Includes deleted categories so old expenses still show their category. */
export function useCategoryMap(): Map<string, Category> {
  return useLiveQuery(async () => new Map((await db.categories.toArray()).map((c) => [c.id, c])), [], new Map());
}

export function useExpensesBetween(fromDate: string, toDate: string) {
  return useLiveQuery(
    () =>
      db.expenses
        .where('date')
        .between(fromDate, toDate, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
    [fromDate, toDate],
    [],
  );
}

export const useMonthExpenses = (month: string) => useExpensesBetween(`${month}-01`, `${month}-31`);

export function useMonthIncomes(month: string) {
  return useLiveQuery(
    () =>
      db.incomes
        .where('date')
        .between(`${month}-01`, `${month}-31`, true, true)
        .filter((i) => !i.deleted)
        .toArray(),
    [month],
    [],
  );
}

export function useBudget(month: string): number | null {
  return useLiveQuery(
    async () => {
      const b = await db.budgets.get(month);
      return b && !b.deleted && b.limit > 0 ? b.limit : null;
    },
    [month],
    null,
  );
}

export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState(getSyncStatus());
  useEffect(() => subscribeSync(setS), []);
  return s;
}
