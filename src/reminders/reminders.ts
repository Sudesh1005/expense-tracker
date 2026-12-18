// Reminder notifications: subscribes this device to Web Push and registers it with the
// reminder Worker (worker/). Only the push subscription and reminder settings leave the
// device; expense data never does.

const API = import.meta.env.VITE_REMINDER_API?.replace(/\/+$/, '');
const VAPID_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;

const SETTINGS_KEY = 'et.reminders';
const PING_KEY = 'et.reminders.ping';
const REFRESH_KEY = 'et.reminders.refreshed';
const PING_EVERY_MS = 5 * 60 * 1000;
const REFRESH_EVERY_MS = 24 * 60 * 60 * 1000;

export type ReminderInterval = 1 | 30 | 60 | 120;

export interface ReminderSettings {
  enabled: boolean;
  interval: ReminderInterval;
  /** Minutes after midnight, local time. */
  start: number;
  end: number;
}

export const DEFAULT_REMINDERS: ReminderSettings = { enabled: false, interval: 60, start: 9 * 60, end: 22 * 60 };

export type ReminderSupport = 'ok' | 'not-configured' | 'unsupported' | 'ios-install' | 'denied';

export function loadReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_REMINDERS, ...(JSON.parse(raw) as Partial<ReminderSettings>) } : DEFAULT_REMINDERS;
  } catch {
    return DEFAULT_REMINDERS;
  }
}

function storeSettings(s: ReminderSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export function reminderSupport(): ReminderSupport {
  if (!API || !VAPID_KEY) return 'not-configured';
  const hasPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!hasPush) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches;
    return ios && !standalone ? 'ios-install' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function post<T = { ok: boolean }>(path: string, body: unknown): Promise<T> {
  if (!API) throw new Error('Reminders are not set up for this app.');
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Reminder server error (${res.status})`);
  return data;
}

async function currentSubscription(create: boolean): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing || !create) return existing;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_KEY!) };
  try {
    return await reg.pushManager.subscribe(options);
  } catch (e) {
    // A subscription made with an older server key blocks a new one: drop it and retry.
    const stale = await reg.pushManager.getSubscription();
    if (!stale) throw e;
    await stale.unsubscribe();
    return reg.pushManager.subscribe(options);
  }
}

async function register(sub: PushSubscription, s: ReminderSettings) {
  await post('/subscribe', {
    subscription: sub.toJSON(),
    interval: s.interval,
    start: s.start,
    end: s.end,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  localStorage.setItem(REFRESH_KEY, String(Date.now()));
}

/** Must be called from a click: asks for notification permission, then subscribes. */
export async function enableReminders(s: ReminderSettings): Promise<ReminderSettings> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notifications are blocked for this site. Allow them in your browser settings, then try again.'
        : 'Notification permission was not given.',
    );
  }
  const sub = await currentSubscription(true);
  if (!sub) throw new Error('Could not subscribe to notifications.');
  const next = { ...s, enabled: true };
  await register(sub, next);
  storeSettings(next);
  return next;
}

/** Saves new interval or hours; re-registers with the server when reminders are on. */
export async function updateReminders(s: ReminderSettings): Promise<void> {
  if (s.enabled) {
    const sub = await currentSubscription(true);
    if (sub) await register(sub, s);
  }
  storeSettings(s);
}

export async function disableReminders(): Promise<void> {
  const s = loadReminderSettings();
  storeSettings({ ...s, enabled: false });
  if (!('serviceWorker' in navigator)) return;
  const sub = await currentSubscription(false).catch(() => null);
  if (!sub) return;
  await post('/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

export async function sendTestReminder(): Promise<void> {
  const sub = await currentSubscription(false);
  if (!sub) throw new Error('This device is not subscribed. Turn reminders off and on again.');
  const r = await post<{ ok: boolean; subscribed?: boolean; status?: number }>('/test', { endpoint: sub.endpoint });
  if (r.subscribed === false) {
    await register(sub, loadReminderSettings());
    await post('/test', { endpoint: sub.endpoint });
  } else if (!r.ok) {
    throw new Error(`The push service refused the message (${r.status ?? 'unknown'}).`);
  }
}

/** Tells the server an expense was just added, so the next reminder can be skipped. */
export function notifyExpenseAdded(): void {
  if (!loadReminderSettings().enabled || reminderSupport() !== 'ok') return;
  const last = Number(localStorage.getItem(PING_KEY) || 0);
  if (Date.now() - last < PING_EVERY_MS) return;
  localStorage.setItem(PING_KEY, String(Date.now()));
  void currentSubscription(false)
    .then((sub) => (sub ? post('/ping', { endpoint: sub.endpoint }) : undefined))
    .catch(() => undefined);
}

/**
 * Once a day, re-registers this device so the server keeps a current subscription
 * (push services rotate them) and the current time zone.
 */
export function refreshReminders(): void {
  const s = loadReminderSettings();
  if (!s.enabled || reminderSupport() !== 'ok' || Notification.permission !== 'granted') return;
  const last = Number(localStorage.getItem(REFRESH_KEY) || 0);
  if (Date.now() - last < REFRESH_EVERY_MS) return;
  void currentSubscription(true)
    .then((sub) => (sub ? register(sub, s) : undefined))
    .catch(() => undefined);
}
