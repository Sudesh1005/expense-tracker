import { isConfigured } from '../auth/google';

export function Connect({ onConnect, busy, error }: { onConnect: () => void; busy: boolean; error: string | null }) {
  return (
    <div className="connect">
      <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" width={88} height={88} className="connect-logo" />
      <h1>Expense Tracker</h1>
      <p className="muted">
        Your expenses are saved in <strong>your own Google Drive</strong>, in a private app folder. No one else,
        including us, has a copy.
      </p>

      <ul className="connect-points">
        <li>🔒 Only this app's own file is accessible, not your other Drive files</li>
        <li>📱 Works offline and syncs when you're back online</li>
        <li>💻 Same data on every device you sign in on</li>
      </ul>

      {!isConfigured() ? (
        <p className="error">
          Google Client ID is missing. Create <code>.env.local</code> with <code>VITE_GOOGLE_CLIENT_ID</code> (see
          README.md).
        </p>
      ) : (
        <button className="btn google" onClick={onConnect} disabled={busy}>
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/>
            <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/>
            <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.9l7.9-6.2z"/>
            <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/>
          </svg>
          {busy ? 'Connecting…' : 'Connect your Google Drive'}
        </button>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  );
}
