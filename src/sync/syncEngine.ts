import { getValidToken } from '../auth/google';
import { createDataFile, findDataFile, readDataFile, updateDataFile } from '../drive/driveApi';
import {
  clearRecords,
  db,
  defaultCategories,
  getMeta,
  setMeta,
  type Budget,
  type Category,
  type Expense,
  type Income,
} from '../db/localDb';
import { AuthRequiredError, DriveError, errMsg } from '../lib/errors';

/** Shape of the JSON file stored in the user's Google Drive (appDataFolder). */
export interface DataFile {
  schemaVersion: 1;
  updatedAt: number;
  /**
   * Changes when the user deletes all data. A device whose last-seen datasetId differs from the
   * file's knows the data was wiped elsewhere, and clears its local copy instead of merging it
   * back (which would resurrect the deleted data).
   */
  datasetId?: string;
  expenses: Expense[];
  /** Added later: files written before income existed have no `incomes`. */
  incomes: Income[];
  categories: Category[];
  budgets: Budget[];
}

export type SyncState = 'idle' | 'syncing' | 'offline' | 'needs-auth' | 'error';

export interface SyncStatus {
  state: SyncState;
  pending: boolean; // local changes not yet in Drive
  lastSyncedAt?: number;
  error?: string;
}

// ---------- status pub/sub ----------

let status: SyncStatus = { state: 'idle', pending: false };
const listeners = new Set<(s: SyncStatus) => void>();

export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeSync(fn: (s: SyncStatus) => void): () => void {
  listeners.add(fn);
  fn(status);
  return () => {
    listeners.delete(fn);
  };
}

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l(status));
}

// ---------- change tracking ----------
// localSeq increments on every local write; syncedSeq records the last seq that reached Drive.

export async function markLocalChange(): Promise<void> {
  const seq = ((await getMeta<number>('localSeq')) ?? 0) + 1;
  await setMeta('localSeq', seq);
  setStatus({ pending: true });
  scheduleSync();
}

async function hasPending(): Promise<boolean> {
  const local = (await getMeta<number>('localSeq')) ?? 0;
  const synced = (await getMeta<number>('syncedSeq')) ?? 0;
  return local > synced;
}

// ---------- merge ----------

type Rec = { id: string; updatedAt: number };

function mergeRecords<T extends Rec>(local: T[], remote: T[]): { merged: T[]; remoteStale: boolean } {
  const map = new Map<string, T>();
  for (const r of remote) map.set(r.id, r);
  let remoteStale = false;
  for (const l of local) {
    const r = map.get(l.id);
    if (!r || l.updatedAt > r.updatedAt) {
      map.set(l.id, l);
      remoteStale = true;
    }
  }
  return { merged: [...map.values()], remoteStale };
}

function parseDataFile(raw: unknown): DataFile {
  const o = (raw ?? {}) as Partial<DataFile>;
  return {
    schemaVersion: 1,
    updatedAt: Number(o.updatedAt) || 0,
    datasetId: typeof o.datasetId === 'string' ? o.datasetId : undefined,
    expenses: Array.isArray(o.expenses) ? o.expenses : [],
    incomes: Array.isArray(o.incomes) ? o.incomes : [],
    categories: Array.isArray(o.categories) ? o.categories : [],
    budgets: Array.isArray(o.budgets) ? o.budgets : [],
  };
}

/** Writes incoming records only where they are newer than what is stored locally (safe against edits made mid-sync). */
async function applyToLocal(data: DataFile): Promise<void> {
  await db.transaction('rw', [db.expenses, db.incomes, db.categories, db.budgets], async () => {
    const pairs = [
      [db.expenses, data.expenses],
      [db.incomes, data.incomes],
      [db.categories, data.categories],
      [db.budgets, data.budgets],
    ] as const;
    for (const [table, incoming] of pairs) {
      const existing = await (table as typeof db.expenses).bulkGet(incoming.map((r) => r.id));
      const toPut = incoming.filter((r, i) => !existing[i] || r.updatedAt > existing[i]!.updatedAt);
      if (toPut.length) await (table as typeof db.expenses).bulkPut(toPut as Expense[]);
    }
  });
}

// ---------- sync ----------

let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

export function scheduleSync(delayMs = 2000) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delayMs);
}

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await doSync();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function doSync(): Promise<void> {
  const pending = await hasPending();
  if (!navigator.onLine) return setStatus({ state: 'offline', pending });
  if (!getValidToken()) return setStatus({ state: 'needs-auth', pending });

  setStatus({ state: 'syncing', error: undefined, pending });
  try {
    const startSeq = (await getMeta<number>('localSeq')) ?? 0;

    // 1. locate the Drive file
    let fileId = await getMeta<string>('driveFileId');
    let remote: DataFile | null = null;
    if (fileId) {
      try {
        remote = parseDataFile(await readDataFile(fileId));
      } catch (e) {
        if (e instanceof DriveError && e.status === 404) fileId = undefined;
        else throw e;
      }
    }
    if (!fileId) {
      fileId = (await findDataFile()) ?? undefined;
      if (fileId) remote = parseDataFile(await readDataFile(fileId));
    }

    // 2. dataset check: was everything deleted from another device?
    const localDatasetId = await getMeta<string>('datasetId');
    if (remote?.datasetId && localDatasetId && remote.datasetId !== localDatasetId) {
      await clearRecords(); // unsynced local edits are dropped too: the user deleted everything
    }
    const datasetId = remote?.datasetId ?? localDatasetId ?? crypto.randomUUID();
    const datasetChanged = remote?.datasetId !== datasetId; // legacy file without an id, or a new file

    // 3. merge local + remote
    const local: DataFile = {
      schemaVersion: 1,
      updatedAt: Date.now(),
      expenses: await db.expenses.toArray(),
      incomes: await db.incomes.toArray(),
      categories: await db.categories.toArray(),
      budgets: await db.budgets.toArray(),
    };
    const e = mergeRecords(local.expenses, remote?.expenses ?? []);
    const inc = mergeRecords(local.incomes, remote?.incomes ?? []);
    const c = mergeRecords(local.categories, remote?.categories ?? []);
    const b = mergeRecords(local.budgets, remote?.budgets ?? []);
    const merged: DataFile = {
      schemaVersion: 1,
      updatedAt: Date.now(),
      datasetId,
      expenses: e.merged,
      incomes: inc.merged,
      categories: c.merged,
      budgets: b.merged,
    };

    // 4. pull: remote changes into IndexedDB
    if (remote) await applyToLocal(merged);

    // 5. push: upload if Drive is missing anything
    if (!fileId) fileId = await createDataFile(merged);
    else if (e.remoteStale || inc.remoteStale || c.remoteStale || b.remoteStale || datasetChanged) await updateDataFile(fileId, merged);

    await setMeta('driveFileId', fileId);
    await setMeta('datasetId', datasetId);
    await setMeta('syncedSeq', startSeq);
    const lastSyncedAt = Date.now();
    await setMeta('lastSyncedAt', lastSyncedAt);

    const stillPending = await hasPending();
    if (stillPending) again = true;
    setStatus({ state: 'idle', pending: stillPending, lastSyncedAt });
  } catch (err) {
    const pendingNow = await hasPending();
    if (err instanceof AuthRequiredError) setStatus({ state: 'needs-auth', pending: pendingNow });
    else if (err instanceof TypeError || !navigator.onLine) setStatus({ state: 'offline', pending: pendingNow });
    else setStatus({ state: 'error', error: errMsg(err), pending: pendingNow });
  }
}

/**
 * Permanently deletes all data: replaces the Drive file with an empty dataset (default categories only)
 * under a new datasetId, then clears this device. Other devices wipe themselves on their next sync.
 * Runs exclusively with sync so an in-flight sync cannot re-upload the old data afterwards.
 */
export async function deleteAllData(): Promise<void> {
  clearTimeout(timer);
  while (running) await running.catch(() => {});

  const job = (async () => {
    if (!navigator.onLine) throw new Error('You are offline. Connect to the internet to delete your data.');
    if (!getValidToken()) throw new AuthRequiredError('Google session expired. Reconnect and try again.');

    const datasetId = crypto.randomUUID();
    const empty: DataFile = {
      schemaVersion: 1,
      updatedAt: Date.now(),
      datasetId,
      expenses: [],
      incomes: [],
      categories: defaultCategories(),
      budgets: [],
    };
    let fileId = (await getMeta<string>('driveFileId')) ?? (await findDataFile()) ?? undefined;
    try {
      if (fileId) await updateDataFile(fileId, empty);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) throw err;
      fileId = undefined;
    }
    if (!fileId) fileId = await createDataFile(empty);

    await clearRecords();
    await db.categories.bulkPut(empty.categories);
    const seq = (await getMeta<number>('localSeq')) ?? 0;
    await setMeta('syncedSeq', seq);
    await setMeta('driveFileId', fileId);
    await setMeta('datasetId', datasetId);
    const lastSyncedAt = Date.now();
    await setMeta('lastSyncedAt', lastSyncedAt);
    setStatus({ state: 'idle', pending: false, error: undefined, lastSyncedAt });
  })();

  running = job.then(
    () => undefined,
    () => undefined,
  );
  try {
    await job;
  } finally {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  }
}

/** Sync on start, when coming back online, when the app becomes visible, and every 5 minutes. Returns cleanup. */
export function startAutoSync(): () => void {
  void getMeta<number>('lastSyncedAt').then((t) => t && setStatus({ lastSyncedAt: t }));
  void syncNow();
  const onOnline = () => void syncNow();
  const onOffline = () => setStatus({ state: 'offline' });
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow();
  };
  const interval = setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, 5 * 60 * 1000);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(interval);
    clearTimeout(timer);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
