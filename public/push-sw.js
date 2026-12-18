// Loaded into the generated service worker (vite.config.ts -> workbox.importScripts).
// Shows reminder notifications and opens the Add expense sheet when one is tapped.

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const scope = self.registration.scope;
  event.waitUntil(
    self.registration.showNotification(data.title || 'Expense Tracker', {
      body: data.body || 'Spent anything recently? Tap to add it.',
      tag: data.tag || 'expense-reminder',
      renotify: true,
      icon: scope + 'icons/icon-192.png',
      data: { url: scope + '?add=1' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const scope = self.registration.scope;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => w.url.startsWith(scope));
      if (open) {
        // Message first: focus() can be refused, and the sheet should still open.
        open.postMessage({ type: 'open-add-expense' });
        await open.focus().catch(() => undefined);
      } else {
        await self.clients.openWindow(scope + '?add=1');
      }
    })(),
  );
});
