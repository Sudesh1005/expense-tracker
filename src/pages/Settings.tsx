import { useEffect, useRef, useState } from 'react';
import type { UserInfo } from '../auth/google';
import { DeleteAllDialog } from '../components/DeleteAllDialog';
import { ReminderCard } from '../components/ReminderCard';
import { commitCsvImport, previewCsvImport, type ImportPreview } from '../db/importCsv';
import { deleteCategory, saveCategory } from '../db/repo';
import { useCategories, useSyncStatus } from '../hooks/useData';
import { downloadExpensesCsv } from '../lib/backup';
import { errMsg } from '../lib/errors';
import { formatMoney, timeAgo } from '../lib/format';
import { canInstall, onInstallChange, promptInstall } from '../lib/install';
import { getTheme, setTheme, type ThemeChoice } from '../lib/theme';
import { syncNow } from '../sync/syncEngine';

export function Settings({
  user,
  onReconnect,
  onDisconnect,
}: {
  user: UserInfo;
  onReconnect: () => Promise<void>;
  onDisconnect: () => void;
}) {
  const sync = useSyncStatus();
  const [deleting, setDeleting] = useState(false);
  const [installable, setInstallable] = useState(canInstall());
  useEffect(() => onInstallChange(() => setInstallable(canInstall())), []);

  const statusText = {
    idle: sync.pending ? 'Changes waiting to upload' : 'Up to date',
    syncing: 'Syncing…',
    offline: 'Offline. Changes will upload when you are back online.',
    'needs-auth': 'Google session expired. Reconnect to sync.',
    error: sync.error ?? 'Sync failed',
  }[sync.state];

  return (
    <div className="stack">
      <section className="card account">
        {user.picture ? (
          <img src={user.picture} alt="" width={48} height={48} referrerPolicy="no-referrer" />
        ) : (
          <span className="avatar-fallback">{(user.name ?? user.email)[0]?.toUpperCase()}</span>
        )}
        <div className="grow">
          <div className="strong">{user.name ?? 'Google account'}</div>
          <div className="muted small">{user.email}</div>
        </div>
      </section>

      <section className="card">
        <h3>Google Drive sync</h3>
        <p className={sync.state === 'error' ? 'error' : 'muted'}>{statusText}</p>
        {sync.lastSyncedAt && <p className="muted small">Last synced {timeAgo(sync.lastSyncedAt)}</p>}
        <p className="muted small">
          Data is stored as <code>expense-tracker-data.json</code> in this app's private folder in your Drive.
        </p>
        <div className="btn-row">
          {sync.state === 'needs-auth' ? (
            <button className="btn primary" onClick={() => void onReconnect()}>
              Reconnect Google
            </button>
          ) : (
            <button className="btn" onClick={() => void syncNow()} disabled={sync.state === 'syncing'}>
              Sync now
            </button>
          )}
        </div>
      </section>

      <ThemeCard />

      <ReminderCard />

      <CategoryManager />

      <section className="card">
        <h3>Data</h3>
        <p className="muted small">
          CSV columns: <code>Date,Type,Category,Amount,Note</code> (Type is Expense or Income). Import accepts files
          made by Export CSV.
        </p>
        <div className="btn-row">
          <button className="btn" onClick={() => void downloadExpensesCsv()}>
            Export CSV
          </button>
          <CsvImportButton />
          {installable && (
            <button className="btn" onClick={() => void promptInstall()}>
              Install app
            </button>
          )}
        </div>
      </section>

      <section className="card danger-zone">
        <h3>Danger zone</h3>
        <p className="muted small">
          Permanently delete all your expenses, categories and budgets from Google Drive and every device. You will
          be asked to download a copy first.
        </p>
        <button className="btn danger" onClick={() => setDeleting(true)}>
          Delete all data
        </button>
      </section>
      {deleting && <DeleteAllDialog onClose={() => setDeleting(false)} onReconnect={onReconnect} />}

      <section className="card">
        <h3>Disconnect</h3>
        <p className="muted small">
          Signs out and removes data from this device. Your data stays safe in your Google Drive.
        </p>
        <button
          className="btn danger-outline"
          onClick={() => {
            const warn = sync.pending
              ? 'Some changes have not been uploaded to Drive yet and will be lost. Disconnect anyway?'
              : 'Disconnect Google and clear data on this device?';
            if (confirm(warn)) onDisconnect();
          }}
        >
          Disconnect Google
        </button>
      </section>
    </div>
  );
}

const THEMES: [ThemeChoice, string][] = [
  ['auto', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function ThemeCard() {
  const [theme, setChoice] = useState<ThemeChoice>(getTheme);
  return (
    <section className="card">
      <h3>Theme</h3>
      <div className="seg theme-seg" role="radiogroup" aria-label="Theme">
        {THEMES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            className={theme === value ? 'active' : ''}
            onClick={() => {
              setTheme(value);
              setChoice(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="muted small theme-note">
        {theme === 'auto' ? 'Follows your phone or computer setting.' : `Always ${theme}, whatever your device uses.`}
      </p>
    </section>
  );
}

function CategoryManager() {
  const categories = useCategories();
  const [icon, setIcon] = useState('🏷️');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#6366f1');

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await saveCategory({ name, icon, color });
    setName('');
  }

  return (
    <section className="card">
      <h3>Categories</h3>
      <ul className="cat-list">
        {categories.map((c) => (
          <li key={c.id}>
            <span className="cat-bubble" style={{ background: c.color + '22', color: c.color }}>
              {c.icon}
            </span>
            <span className="grow">{c.name}</span>
            <button
              className="link"
              onClick={() => {
                const n = prompt('Rename category', c.name);
                if (n && n.trim()) void saveCategory({ ...c, name: n });
              }}
            >
              Rename
            </button>
            <button
              className="link danger"
              onClick={() => {
                if (confirm(`Delete "${c.name}"? Existing expenses keep showing it.`)) void deleteCategory(c.id);
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      <form className="cat-add" onSubmit={add}>
        <input className="emoji-input" value={icon} onChange={(e) => setIcon(e.target.value)} aria-label="Icon" maxLength={4} />
        <input className="grow" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} />
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Color" />
        <button className="btn primary">Add</button>
      </form>
    </section>
  );
}

function CsvImportButton() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setDone(null);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('File is too large (max 5 MB).');
      setPreview(await previewCsvImport(await file.text()));
    } catch (err) {
      setError(errMsg(err));
      setPreview(null);
    }
  }

  async function confirmImport() {
    if (!preview) return;
    setBusy(true);
    try {
      setDone(await commitCsvImport(preview));
      setPreview(null);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  const counts = { expense: 0, expenseTotal: 0, income: 0, incomeTotal: 0 };
  for (const r of preview?.rows ?? []) {
    if (r.kind === 'income') (counts.income++, (counts.incomeTotal += r.amount));
    else (counts.expense++, (counts.expenseTotal += r.amount));
  }
  const close = () => {
    setPreview(null);
    setError('');
  };

  return (
    <>
      <button className="btn" onClick={() => fileRef.current?.click()}>
        Import CSV
      </button>
      <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={onFile} />

      {done !== null && (
        <div className="backdrop" onClick={() => setDone(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Import complete</h2>
            <p>✅ {done} {done === 1 ? 'entry' : 'entries'} imported. They will sync to Google Drive in a few seconds.</p>
            <button className="btn primary" onClick={() => setDone(null)}>
              OK
            </button>
          </div>
        </div>
      )}

      {(preview || error) && (
        <div className="backdrop" onClick={close}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2>Import CSV</h2>
              <button className="icon-btn" aria-label="Close" onClick={close}>
                ✕
              </button>
            </div>
            {error && <p className="error">{error}</p>}
            {preview && (
              <>
                <ul className="import-summary">
                  <li>
                    ✅ <strong>{counts.expense}</strong> expenses to import ({formatMoney(counts.expenseTotal)})
                  </li>
                  {counts.income > 0 && (
                    <li>
                      💰 <strong>{counts.income}</strong> income entries to import ({formatMoney(counts.incomeTotal)})
                    </li>
                  )}
                  {preview.duplicates > 0 && (
                    <li>
                      ⏭️ <strong>{preview.duplicates}</strong> already in the app, will be skipped
                    </li>
                  )}
                  {preview.newCategories.length > 0 && (
                    <li>
                      🏷️ New categories: <strong>{preview.newCategories.join(', ')}</strong>
                    </li>
                  )}
                  {preview.errors.length > 0 && (
                    <li className="bad">
                      ⚠️ <strong>{preview.errors.length}</strong> rows have errors and will be skipped
                    </li>
                  )}
                </ul>
                {preview.errors.length > 0 && (
                  <ul className="import-errors muted small">
                    {preview.errors.slice(0, 5).map((e) => (
                      <li key={e.line}>
                        Row {e.line}: {e.message}
                      </li>
                    ))}
                    {preview.errors.length > 5 && <li>…and {preview.errors.length - 5} more</li>}
                  </ul>
                )}
                <div className="sheet-actions">
                  <button className="btn" onClick={close}>
                    Cancel
                  </button>
                  <button
                    className="btn primary grow"
                    disabled={busy || preview.rows.length === 0}
                    onClick={() => void confirmImport()}
                  >
                    {busy ? 'Importing…' : `Import ${preview.rows.length} ${preview.rows.length === 1 ? 'entry' : 'entries'}`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
