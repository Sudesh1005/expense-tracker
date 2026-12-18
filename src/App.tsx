import { useCallback, useEffect, useState } from 'react';
import { fetchUserInfo, revokeAccess, signIn, type UserInfo } from './auth/google';
import { ExpenseSheet, type EntryKind } from './components/ExpenseSheet';
import { MonthPicker } from './components/MonthPicker';
import { SyncBadge } from './components/SyncBadge';
import { clearAllLocalData, getMeta, seedDefaultsIfEmpty, setMeta, type Expense, type Income } from './db/localDb';
import { useSyncStatus } from './hooks/useData';
import { errMsg } from './lib/errors';
import { currentMonth } from './lib/format';
import { Connect } from './pages/Connect';
import { Dashboard } from './pages/Dashboard';
import { ExpenseList } from './pages/ExpenseList';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';
import { disableReminders, refreshReminders } from './reminders/reminders';
import { getSyncStatus, startAutoSync, syncNow } from './sync/syncEngine';

type Phase = 'loading' | 'connect' | 'connecting' | 'ready';

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [user, setUser] = useState<UserInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A returning user goes straight in (local data works offline); first-time users must connect.
  useEffect(() => {
    void getMeta<UserInfo>('user').then((u) => {
      if (u) {
        setUser(u);
        setPhase('ready');
      } else setPhase('connect');
    });
  }, []);

  useEffect(() => {
    if (phase === 'ready') return startAutoSync();
  }, [phase]);

  async function connect() {
    setError(null);
    setPhase('connecting');
    try {
      const tok = await signIn({ prompt: 'select_account' });
      const info = await fetchUserInfo(tok.accessToken);
      const prev = await getMeta<UserInfo>('user');
      if (prev && prev.sub !== info.sub) await clearAllLocalData();

      await seedDefaultsIfEmpty();
      await syncNow(); // pulls existing data from Drive, or creates the file
      const st = getSyncStatus();
      if (st.state === 'error' || st.state === 'needs-auth') throw new Error(st.error ?? 'Could not reach Google Drive.');

      await setMeta('user', info);
      setUser(info);
      setPhase('ready');
    } catch (e) {
      setError(errMsg(e));
      setPhase('connect');
    }
  }

  const reconnect = useCallback(async () => {
    try {
      await signIn({ prompt: '', loginHint: user?.email });
      await syncNow();
    } catch (e) {
      alert(errMsg(e));
    }
  }, [user]);

  async function disconnect() {
    await disableReminders().catch(() => undefined);
    await revokeAccess();
    await clearAllLocalData();
    setUser(null);
    setPhase('connect');
  }

  if (phase === 'loading') return <div className="splash" />;
  if (phase === 'connect' || phase === 'connecting' || !user)
    return <Connect onConnect={connect} busy={phase === 'connecting'} error={error} />;

  return <Shell user={user} onReconnect={reconnect} onDisconnect={disconnect} />;
}

type Tab = 'home' | 'list' | 'reports' | 'settings';

function Shell({
  user,
  onReconnect,
  onDisconnect,
}: {
  user: UserInfo;
  onReconnect: () => Promise<void>;
  onDisconnect: () => void;
}) {
  const [tab, setTab] = useState<Tab>('home');
  const [month, setMonth] = useState(currentMonth());
  const [sheet, setSheet] = useState<{ expense: Expense | null; income?: Income; kind?: EntryKind } | null>(null);
  const sync = useSyncStatus();
  const closeSheet = useCallback(() => setSheet(null), []);
  const edit = (e: Expense) => setSheet({ expense: e });

  // A tapped reminder notification opens the app with ?add=1, or messages an open window.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('add') === '1') {
      setSheet({ expense: null });
      params.delete('add');
      const qs = params.toString();
      history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
    }
    refreshReminders();
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === 'open-add-expense') setSheet({ expense: null });
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  const titles: Record<Tab, string> = { home: 'Overview', list: 'History', reports: 'Reports', settings: 'Settings' };

  return (
    <div className="app">
      <header className="topbar">
        <h1>{titles[tab]}</h1>
        <SyncBadge onReconnect={() => void onReconnect()} />
      </header>

      {sync.state === 'needs-auth' && (
        <div className="banner">
          <span>Google session expired. Your changes are saved on this device.</span>
          <button className="btn small primary" onClick={() => void onReconnect()}>
            Reconnect
          </button>
        </div>
      )}

      <main className="content">
        {tab !== 'settings' && <MonthPicker month={month} onChange={setMonth} />}
        {tab === 'home' && (
          <Dashboard
            month={month}
            onEdit={edit}
            onSeeAll={() => setTab('list')}
            onEditIncome={(i) => setSheet({ expense: null, income: i })}
            onAddIncome={() => setSheet({ expense: null, kind: 'income' })}
          />
        )}
        {tab === 'list' && (
          <ExpenseList month={month} onEdit={edit} onEditIncome={(i) => setSheet({ expense: null, income: i })} />
        )}
        {tab === 'reports' && <Reports month={month} />}
        {tab === 'settings' && <Settings user={user} onReconnect={onReconnect} onDisconnect={onDisconnect} />}
      </main>

      {tab !== 'settings' && (
        <button className="fab" aria-label="Add expense" onClick={() => setSheet({ expense: null })}>
          +
        </button>
      )}

      <nav className="tabbar">
        {(
          [
            ['home', '🏠', 'Home'],
            ['list', '🧾', 'History'],
            ['reports', '📊', 'Reports'],
            ['settings', '⚙️', 'Settings'],
          ] as const
        ).map(([id, icon, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            <span>{icon}</span>
            {label}
          </button>
        ))}
      </nav>

      {sheet && <ExpenseSheet expense={sheet.expense} income={sheet.income} kind={sheet.kind} onClose={closeSheet} />}
    </div>
  );
}
