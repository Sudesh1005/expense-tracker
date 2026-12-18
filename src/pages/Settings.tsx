import { useEffect, useState } from 'react';
import type { UserInfo } from '../auth/google';
import { db } from '../db/localDb';
import { deleteCategory, saveCategory } from '../db/repo';
import { useCategories, useSyncStatus } from '../hooks/useData';
import { canInstall, onInstallChange, promptInstall } from '../lib/install';
import { timeAgo } from '../lib/format';
import { syncNow } from '../sync/syncEngine';

export function Settings({
  user,
  onReconnect,
  onDisconnect,
}: {
  user: UserInfo;
  onReconnect: () => void;
  onDisconnect: () => void;
}) {
  const sync = useSyncStatus();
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
            <button className="btn primary" onClick={onReconnect}>
              Reconnect Google
            </button>
          ) : (
            <button className="btn" onClick={() => void syncNow()} disabled={sync.state === 'syncing'}>
              Sync now
            </button>
          )}
        </div>
      </section>

      <CategoryManager />

      <section className="card">
        <h3>Data</h3>
        <div className="btn-row">
          <button className="btn" onClick={exportCsv}>
            Export CSV
          </button>
          {installable && (
            <button className="btn" onClick={() => void promptInstall()}>
              Install app
            </button>
          )}
        </div>
      </section>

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

async function exportCsv() {
  const [expenses, categories] = await Promise.all([db.expenses.toArray(), db.categories.toArray()]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = expenses
    .filter((e) => !e.deleted)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, esc(catName.get(e.categoryId) ?? 'Uncategorized'), e.amount.toFixed(2), esc(e.note)].join(','));
  const csv = ['Date,Category,Amount,Note', ...rows].join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `expenses-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
