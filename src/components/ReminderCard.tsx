import { useState } from 'react';
import { errMsg } from '../lib/errors';
import {
  disableReminders,
  enableReminders,
  loadReminderSettings,
  reminderSupport,
  sendTestReminder,
  updateReminders,
  type ReminderInterval,
  type ReminderSettings,
} from '../reminders/reminders';

const INTERVALS: [ReminderInterval, string][] = [
  [1, 'Every 1 minute (for testing)'],
  [30, 'Every 30 minutes'],
  [60, 'Every 1 hour'],
  [120, 'Every 2 hours'],
];

const HOURS = Array.from({ length: 24 }, (_, h) => h * 60);

function timeLabel(min: number) {
  const h = Math.floor(min / 60);
  const suffix = h < 12 ? 'AM' : 'PM';
  return `${h % 12 === 0 ? 12 : h % 12}:00 ${suffix}`;
}

export function ReminderCard() {
  const [settings, setSettings] = useState<ReminderSettings>(loadReminderSettings);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const support = reminderSupport();

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (e) {
      setMessage({ text: errMsg(e), error: true });
    } finally {
      setBusy(false);
    }
  }

  function toggle() {
    void run(async () => {
      if (settings.enabled) {
        await disableReminders();
        setSettings({ ...settings, enabled: false });
        setMessage({ text: 'Reminders are off.' });
      } else {
        setSettings(await enableReminders(settings));
        setMessage({ text: 'Reminders are on.' });
      }
    });
  }

  function change(patch: Partial<ReminderSettings>) {
    const next = { ...settings, ...patch };
    if (next.start === next.end) {
      setMessage({ text: 'Start and end time must be different.', error: true });
      return;
    }
    setSettings(next);
    void run(async () => {
      await updateReminders(next);
      if (next.enabled) setMessage({ text: 'Saved.' });
    });
  }

  const unavailable: Record<Exclude<typeof support, 'ok'>, string> = {
    'not-configured': 'Reminders are not set up for this app yet.',
    unsupported: 'This browser does not support notifications.',
    'ios-install': 'On iPhone, first tap Share → Add to Home Screen, then open the app from the Home Screen to turn on reminders.',
    denied: 'Notifications are blocked for this site. Allow them in your browser settings to use reminders.',
  };
  const blocked = support !== 'ok' && !(support === 'denied' && settings.enabled);

  return (
    <section className="card reminders">
      <div className="card-head">
        <h3>Reminders</h3>
        <label className="switch" aria-label="Expense reminders">
          <input
            type="checkbox"
            checked={settings.enabled}
            disabled={busy || (blocked && !settings.enabled)}
            onChange={toggle}
          />
          <span />
        </label>
      </div>
      <p className="muted small">Get a notification to add expenses you might have forgotten.</p>

      {support !== 'ok' ? (
        <p className="error">{unavailable[support]}</p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">How often</span>
            <select
              value={settings.interval}
              disabled={busy}
              onChange={(e) => change({ interval: Number(e.target.value) as ReminderInterval })}
            >
              {INTERVALS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="row-2">
            <label className="field">
              <span className="field-label">From</span>
              <select value={settings.start} disabled={busy} onChange={(e) => change({ start: Number(e.target.value) })}>
                {HOURS.map((m) => (
                  <option key={m} value={m}>
                    {timeLabel(m)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">To</span>
              <select value={settings.end} disabled={busy} onChange={(e) => change({ end: Number(e.target.value) })}>
                {HOURS.map((m) => (
                  <option key={m} value={m}>
                    {timeLabel(m)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {settings.interval === 1 ? (
            <p className="warn-note small">
              Testing mode: a notification every minute within these hours. Switch back to 30 minutes or more after
              checking.
            </p>
          ) : (
            <p className="muted small">
              No notifications outside these hours. If you added an expense in the last 30 minutes, the next
              reminder is skipped.
            </p>
          )}
          {settings.enabled && (
            <button className="btn" disabled={busy} onClick={() => void run(async () => {
              await sendTestReminder();
              setMessage({ text: 'Test notification sent. It should appear in a few seconds.' });
            })}>
              Send test notification
            </button>
          )}
        </>
      )}

      {message && <p className={message.error ? 'error' : 'muted small'}>{message.text}</p>}
    </section>
  );
}
