// Expense reminder service.
// Stores one push subscription per device in KV (no expense data, only reminder settings)
// and sends "add your expenses" notifications to devices that are due. The cron runs every
// minute: devices on the 1-minute testing interval are kept in one FAST_KEY list (one read
// per minute); everyone else is checked on the :00 and :30 runs.

import { b64urlDecode, sendPush } from './webpush.js';

const SMART_SKIP_MS = 30 * 60 * 1000; // no reminder if an expense was added in the last 30 min
const INTERVALS = [1, 30, 60, 120];
const FAST_KEY = 'fast'; // records of devices on the 1-minute interval
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!cors['Access-Control-Allow-Origin'] && request.headers.get('Origin')) {
      return json({ error: 'Origin not allowed' }, 403, cors);
    }

    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return json({ ok: true }, 200, cors);
    if (request.method !== 'POST') return json({ error: 'Not found' }, 404, cors);

    let body;
    try {
      const text = await request.text();
      if (text.length > 4096) return json({ error: 'Request too large' }, 413, cors);
      body = JSON.parse(text);
    } catch {
      return json({ error: 'Invalid JSON' }, 400, cors);
    }

    try {
      switch (pathname) {
        case '/subscribe':
          return json(await subscribe(env, body), 200, cors);
        case '/unsubscribe':
          await removeDevice(env, await keyFor(validEndpoint(body.endpoint)));
          return json({ ok: true }, 200, cors);
        case '/ping':
          return json(await ping(env, body), 200, cors);
        case '/test':
          return json(await test(env, body), 200, cors);
        default:
          return json({ error: 'Not found' }, 404, cors);
      }
    } catch (e) {
      return json({ error: e instanceof BadRequest ? e.message : 'Server error' }, e instanceof BadRequest ? 400 : 500, cors);
    }
  },

  async scheduled(event, env, ctx) {
    const now = event.scheduledTime ?? Date.now();
    const tasks = [runFast(env, now)];
    if (new Date(now).getUTCMinutes() % 30 === 0) tasks.push(runReminders(env, now));
    ctx.waitUntil(Promise.all(tasks));
  },
};

class BadRequest extends Error {}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function validEndpoint(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new BadRequest('Invalid endpoint');
  }
  const okHost = PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h));
  if (url.protocol !== 'https:' || !okHost) throw new BadRequest('Unsupported push service');
  return url.href;
}

async function keyFor(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return 'sub:' + [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

function validTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'Asia/Kolkata';
  }
}

const minuteOfDay = (v) => (Number.isInteger(v) && v >= 0 && v < 1440 && v % 30 === 0 ? v : null);

async function subscribe(env, body) {
  const sub = body.subscription;
  const endpoint = validEndpoint(sub?.endpoint);
  const { p256dh, auth } = sub?.keys ?? {};
  if (typeof p256dh !== 'string' || typeof auth !== 'string') throw new BadRequest('Missing keys');
  if (b64urlDecode(p256dh).length !== 65 || b64urlDecode(auth).length !== 16) throw new BadRequest('Invalid keys');

  const interval = INTERVALS.includes(body.interval) ? body.interval : 60;
  const start = minuteOfDay(body.start) ?? 9 * 60;
  const end = minuteOfDay(body.end) ?? 22 * 60;

  const key = await keyFor(endpoint);
  const prev = await readRecord(env, key);
  const rec = {
    s: { endpoint, keys: { p256dh, auth } },
    i: interval,
    a: start,
    b: end,
    z: validTimeZone(body.tz),
    l: prev?.l ?? 0,
  };
  await writeRecord(env, key, rec);
  if (rec.i === 1 || prev?.i === 1) await updateFast(env, key, rec.i === 1 ? rec : null);
  return { ok: true };
}

async function readFast(env) {
  const v = await env.SUBS.get(FAST_KEY);
  return v ? JSON.parse(v) : {};
}

/** Adds, updates (rec) or removes (null) one device in the 1-minute list. */
async function updateFast(env, key, rec) {
  const fast = await readFast(env);
  if (rec) fast[key] = rec;
  else if (key in fast) delete fast[key];
  else return;
  await env.SUBS.put(FAST_KEY, JSON.stringify(fast));
}

async function removeDevice(env, key) {
  const prev = await readRecord(env, key);
  await env.SUBS.delete(key);
  if (prev?.i === 1) await updateFast(env, key, null);
}

async function readRecord(env, key) {
  const v = await env.SUBS.get(key);
  return v ? JSON.parse(v) : null;
}

async function writeRecord(env, key, rec) {
  const value = JSON.stringify(rec);
  // Metadata comes back with list(), so the cron job needs no per-key reads. It is capped at 1024 bytes.
  await env.SUBS.put(key, value, value.length <= 1000 ? { metadata: rec } : undefined);
}

async function ping(env, body) {
  const key = await keyFor(validEndpoint(body.endpoint));
  const rec = await readRecord(env, key);
  if (!rec) return { ok: false, subscribed: false };
  rec.l = Date.now();
  await writeRecord(env, key, rec);
  if (rec.i === 1) await updateFast(env, key, rec);
  return { ok: true };
}

function vapidFrom(env) {
  return {
    privateJwk: JSON.parse(env.VAPID_PRIVATE_KEY),
    publicKey: env.VAPID_PUBLIC_KEY,
    subject: env.VAPID_SUBJECT,
  };
}

function reminderPayload(env, body) {
  return JSON.stringify({
    title: 'Expense Tracker',
    body,
    tag: 'expense-reminder',
    url: new URL('?add=1', env.APP_URL).href,
  });
}

async function test(env, body) {
  const key = await keyFor(validEndpoint(body.endpoint));
  const rec = await readRecord(env, key);
  if (!rec) return { ok: false, subscribed: false };
  const status = await sendPush(
    rec.s,
    reminderPayload(env, 'Reminders are on. Tap here to add an expense.'),
    vapidFrom(env),
    300,
  );
  if (status === 404 || status === 410) await removeDevice(env, key);
  return { ok: status >= 200 && status < 300, status };
}

/** Local minute of the day in `tz`. */
function localMinute(now, tz) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(now));
  const h = Number(parts.find((p) => p.type === 'hour').value);
  const m = Number(parts.find((p) => p.type === 'minute').value);
  return h * 60 + m;
}

const inWindow = (min, start, end) => (start <= end ? min >= start && min <= end : min >= start || min <= end);

export function isDue(rec, now) {
  const { a: start, b: end, i: interval } = rec;
  if (interval === 1) {
    // Testing interval: every minute within active hours; smart skip is one minute.
    if (rec.l && now - rec.l < 60 * 1000) return false;
    return inWindow(localMinute(now, rec.z), start, end);
  }
  if (rec.l && now - rec.l < SMART_SKIP_MS) return false;
  // Rounded to the nearest 30-minute slot, so a cron that runs a few seconds late still counts.
  const slot = (Math.round(localMinute(now, rec.z) / 30) * 30) % 1440;
  if (!inWindow(slot, start, end)) return false;
  const sinceStart = (slot - start + 1440) % 1440;
  // The first reminder comes one interval after the start of active hours.
  return sinceStart > 0 && sinceStart % interval === 0;
}

async function runReminders(env, now) {
  const vapid = vapidFrom(env);
  const payload = reminderPayload(env, 'Spent anything recently? Tap to add it before you forget.');
  const due = [];
  let cursor;
  do {
    const page = await env.SUBS.list({ prefix: 'sub:', cursor });
    for (const k of page.keys) {
      const rec = k.metadata ?? (await readRecord(env, k.name));
      if (rec && rec.i !== 1 && isDue(rec, now)) due.push({ key: k.name, rec });
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);

  // Free plan allows 50 outgoing requests per run, so send to at most 45 devices per slot.
  const batch = due.slice(0, 45);
  await sendAll(env, batch, payload, vapid, 1800);
  console.log(`reminders: ${due.length} due, ${batch.length} sent`);
}

async function sendAll(env, batch, payload, vapid, ttl) {
  const results = await Promise.allSettled(batch.map((d) => sendPush(d.rec.s, payload, vapid, ttl)));
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === 'fulfilled' && (r.value === 404 || r.value === 410)) await removeDevice(env, batch[i].key);
  }
}

async function runFast(env, now) {
  const fast = await readFast(env);
  const due = Object.entries(fast)
    .filter(([, rec]) => isDue(rec, now))
    .map(([key, rec]) => ({ key, rec }))
    .slice(0, 5);
  if (!due.length) return;
  const payload = reminderPayload(env, 'Test reminder (every 1 minute). Tap to add an expense.');
  await sendAll(env, due, payload, vapidFrom(env), 60);
  console.log(`fast reminders: ${due.length} sent`);
}
