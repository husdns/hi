/* Service worker: receives Web Push messages (even while the site is closed),
   shows Arabic RTL notifications, and keeps a tiny offline shell. */
const SHELL = 'tm-shell-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Network-first for page navigations; never touch API calls.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(SHELL).then((c) => c.put('/', copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('/')));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'إشعار', body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'إدارة الطلاب والأقساط';
  const urgent = data.type === 'due' || data.type === 'overdue';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    dir: 'rtl',
    lang: 'ar',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    requireInteraction: urgent,
    vibrate: urgent ? [200, 100, 200, 100, 300] : [120],
    timestamp: Date.now(),
    data: { url: data.url || '/', id: data.id },
    actions: data.url && data.url !== '/' ? [{ action: 'open', title: 'فتح التفاصيل' }] : [],
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        c.postMessage({ type: 'navigate', url: new URL(target).pathname });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  // Browser rotated the subscription: re-subscribe and tell the server (cookie session).
  event.waitUntil((async () => {
    try {
      const keyRes = await fetch('/api/push/key', { credentials: 'same-origin' });
      const { publicKey } = await keyRes.json();
      if (!publicKey) return;
      const pad = '='.repeat((4 - (publicKey.length % 4)) % 4);
      const raw = atob((publicKey + pad).replace(/-/g, '+').replace(/_/g, '/'));
      const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await fetch('/api/push/subscribe', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-requested-with': 'tuition-app' },
        body: JSON.stringify(sub.toJSON()),
      });
    } catch (e) { /* user must re-enable from settings */ }
  })());
});
