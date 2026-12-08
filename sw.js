// ============================================================
// Sarv India MIS — Service Worker for Web Push Notifications
// ============================================================
// This SW handles:
//   1. Push events  → show notification with sound + vibration
//   2. Notification click → open / focus the app
//   3. Notification close → (optional) analytics later
// ============================================================

// The Complaint App page this worker belongs to, derived from where the
// worker itself is served so it keeps working at any repo path
// (user.github.io/repo/ as well as a custom domain root).
//
// It must say complaint.html, NOT index.html: this worker sits at the
// project root, next to the ERP, and index.html there is the ERP — a
// notification tap would have opened the wrong app entirely.
const APP_URL = self.location.origin + self.location.pathname.replace(/sw\.js$/, 'complaint.html');

// ---------- Push Event ----------
self.addEventListener('push', (event) => {
  // Generic fallback only: every complaint push sends its own title / body.
  // (The Complaint App's Tasks system, which used to send "Task Reminder!",
  // has been removed.)
  let data = { title: 'Sarv India', body: 'There is an update in the Complaint App.', taskId: null };

  if (event.data) {
    try {
      const json = event.data.json();
      data = { ...data, ...json };
    } catch (e) {
      data.body = event.data.text() || data.body;
    }
  }

  // A push may name the page it is about (reminders send "my-requests.html" / "launcher.html"); only our own site
  let url = APP_URL;
  if (data.url) {
    try {
      const u = new URL(data.url, self.registration.scope);
      if (u.origin === self.location.origin) url = u.href;
    } catch (e) { /* keep the default */ }
  }

  const options = {
    body: data.body,
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    tag: data.taskId ? `task-${data.taskId}` : (data.url ? 'sarv-' + data.title : 'sarv-push'),
    renotify: true,
    requireInteraction: true,   // stays until user taps
    vibrate: [300, 150, 300, 150, 300, 150, 300],
    data: { url: url, taskId: data.taskId },
    actions: [
      { action: 'open', title: 'Open App' },
      { action: 'dismiss', title: 'Dismiss' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// ---------- Notification Click ----------
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') return;

  const url = (event.notification.data && event.notification.data.url) || APP_URL;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // If the Complaint App is already open, focus that tab.
      // Matched on complaint.html, not index.html: this worker's scope is the
      // whole project root, so an open ERP tab would otherwise be focused
      // instead — and the complaint the notification is about never shown.
      const page = new URL(url).pathname;
      for (const client of windowClients) {
        if (new URL(client.url).pathname === page && 'focus' in client) {
          return client.focus();
        }
      }
      // Otherwise open new window
      return clients.openWindow(url);
    })
  );
});

// ---------- Activate: claim all clients immediately ----------
self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

// ---------- Install: skip waiting ----------
self.addEventListener('install', () => {
  self.skipWaiting();
});

// ---------- Fetch: nothing is changed or cached; only so older browsers offer "Install app" ----------
self.addEventListener('fetch', () => {});
