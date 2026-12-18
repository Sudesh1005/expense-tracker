import { AuthRequiredError } from '../lib/errors';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const SCOPES = [DRIVE_SCOPE, 'openid', 'email', 'profile'].join(' ');
const TOKEN_KEY = 'et.token';

export interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

export interface UserInfo {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

export function isConfigured(): boolean {
  return !!CLIENT_ID;
}

// ---- token storage (access tokens live ~1 hour; there is no refresh token in a frontend-only app) ----

export function getValidToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const tok = JSON.parse(raw) as StoredToken;
    return tok.expiresAt > Date.now() ? tok : null;
  } catch {
    return null;
  }
}

function saveToken(tok: StoredToken) {
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tok));
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

// ---- Google Identity Services ----

function waitForGis(timeoutMs = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (window.google?.accounts?.oauth2) return resolve();
      if (Date.now() - start > timeoutMs) {
        return reject(new Error('Could not load Google sign-in. Check your internet connection.'));
      }
      setTimeout(tick, 100);
    };
    tick();
  });
}

type Pending = { resolve: (t: StoredToken) => void; reject: (e: Error) => void };
let client: google.accounts.oauth2.TokenClient | null = null;
let pending: Pending | null = null;

async function getClient(): Promise<google.accounts.oauth2.TokenClient> {
  await waitForGis();
  if (client) return client;
  client = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID!,
    scope: SCOPES,
    callback: (resp) => {
      const p = pending;
      pending = null;
      if (!p) return;
      if (resp.error) return p.reject(new Error(resp.error_description || resp.error));
      if (!google.accounts.oauth2.hasGrantedAllScopes(resp, DRIVE_SCOPE)) {
        return p.reject(
          new Error('Google Drive access was not granted. Please tick the Drive permission to continue.'),
        );
      }
      const tok: StoredToken = {
        accessToken: resp.access_token,
        // renew a minute early
        expiresAt: Date.now() + (resp.expires_in - 60) * 1000,
      };
      saveToken(tok);
      p.resolve(tok);
    },
    error_callback: (err) => {
      const p = pending;
      pending = null;
      if (!p) return;
      if (err.type === 'popup_closed') p.reject(new Error('The sign-in window was closed.'));
      else if (err.type === 'popup_failed_to_open')
        p.reject(new Error('The sign-in popup was blocked. Allow popups for this site and try again.'));
      else p.reject(new Error(err.message || err.type));
    },
  });
  return client;
}

/**
 * Opens the Google consent / account popup. Must be called from a user gesture (click),
 * otherwise the browser blocks the popup.
 */
export async function signIn(
  opts: { prompt?: '' | 'consent' | 'select_account'; loginHint?: string } = {},
): Promise<StoredToken> {
  if (!CLIENT_ID) throw new Error('VITE_GOOGLE_CLIENT_ID is not set. See README.md.');
  const c = await getClient();
  pending?.reject(new Error('Sign-in restarted'));
  return new Promise<StoredToken>((resolve, reject) => {
    pending = { resolve, reject };
    c.requestAccessToken({ prompt: opts.prompt ?? '', login_hint: opts.loginHint });
  });
}

export async function fetchUserInfo(accessToken: string): Promise<UserInfo> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new AuthRequiredError();
  if (!res.ok) throw new Error(`Could not read your Google profile (${res.status})`);
  const u = (await res.json()) as UserInfo;
  return { sub: u.sub, email: u.email, name: u.name, picture: u.picture };
}

export function revokeAccess(): Promise<void> {
  const tok = getValidToken();
  clearToken();
  if (!tok || !window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve) => google.accounts.oauth2.revoke(tok.accessToken, () => resolve()));
}
