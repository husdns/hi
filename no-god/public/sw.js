/* NO GOD — Service Worker
 * Receives Web Push messages (even when the site is closed) and shows them.
 * No secrets live here: the payload is encrypted end-to-end by the Worker and
 * decrypted by the browser before this `push` event fires.
 */
const VERSION = "nogod-v1";
const SHELL = ["/", "/manifest.json", "/icons/icon-192.png", "/icons/badge-96.png"];
const DEFAULTS = { title: "NO GOD", body: "خرب الله", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", url: "/" };

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Network-first for page loads (so deploys show up immediately), cached shell when offline.
// The API is never cached.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(async () => (await caches.match("/")) || Response.error()));
    return;
  }
  if (url.pathname.startsWith("/icons/") || url.pathname.startsWith("/assets/")) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
  }
});

function sameOriginUrl(u) {
  try {
    const url = new URL(u || "/", self.location.origin);
    return url.protocol === "https:" || url.origin === self.location.origin ? url.href : self.location.origin + "/";
  } catch { return self.location.origin + "/"; }
}

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {
    try { data = { body: event.data && event.data.text() }; } catch { data = {}; }
  }
  const title = data.title || DEFAULTS.title;
  const options = {
    body: data.body || DEFAULTS.body,
    icon: data.icon || DEFAULTS.icon,
    badge: data.badge || DEFAULTS.badge,
    image: data.image || undefined,
    tag: data.test ? "nogod-test" : (data.tag || "nogod"),
    renotify: true,            // vibrate/sound again even though the tag replaces the previous one
    timestamp: data.ts || Date.now(),
    dir: "auto",
    lang: "ar",
    vibrate: [80, 40, 160],
    data: { url: sameOriginUrl(data.url) },
  };
  // Every push MUST show a notification (userVisibleOnly) — browsers revoke silent pushers.
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin && "focus" in c) {
        if ("navigate" in c && c.url !== target) { try { await c.navigate(target); } catch { /* cross-origin */ } }
        return c.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});

// The browser rotated the push channel (expiry / key change): re-register the new one, drop the old one.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    const cfg = await fetch("/api/config").then((r) => r.json());
    if (!cfg.vapidPublicKey) return;
    const pad = "=".repeat((4 - (cfg.vapidPublicKey.length % 4)) % 4);
    const raw = atob((cfg.vapidPublicKey + pad).replace(/-/g, "+").replace(/_/g, "/"));
    const key = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
    const sub = event.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await fetch("/api/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON(), oldEndpoint: event.oldSubscription ? event.oldSubscription.endpoint : undefined }),
    });
  })());
});
