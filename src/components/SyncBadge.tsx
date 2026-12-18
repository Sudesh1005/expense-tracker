import { useSyncStatus } from '../hooks/useData';
import { syncNow } from '../sync/syncEngine';

export function SyncBadge({ onReconnect }: { onReconnect: () => void }) {
  const s = useSyncStatus();
  const map = {
    syncing: { text: 'Syncing…', cls: 'info' },
    offline: { text: 'Offline', cls: 'warn' },
    'needs-auth': { text: 'Reconnect', cls: 'warn' },
    error: { text: 'Sync error', cls: 'bad' },
    idle: s.pending ? { text: 'Pending', cls: 'info' } : { text: 'Synced', cls: 'ok' },
  } as const;
  const { text, cls } = map[s.state];
  return (
    <button
      className={`sync-badge ${cls}`}
      title={s.error ?? 'Sync with Google Drive'}
      onClick={() => (s.state === 'needs-auth' ? onReconnect() : void syncNow())}
    >
      <span className="dot" />
      {text}
    </button>
  );
}
