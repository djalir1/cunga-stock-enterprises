/* Cunga Stock Inganda service worker.
 * Caches the app itself (HTML, JS, CSS, icons, item photos) so it opens fast
 * and still shows the app shell on a bad connection. Factory data (Supabase API)
 * is never cached: stock and production are always live.
 */
const VERSION = 'v2';
const SHELL = `inganda-shell-${VERSION}`;
const ASSETS = `inganda-assets-${VERSION}`;
const PHOTOS = 'inganda-item-photos';
const PRECACHE = ['/', '/index.html', '/site.webmanifest', '/icon-192.png', '/icon-512.png', '/cunga-logo-nobg.png', '/favicon.ico'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(c => c.addAll(PRECACHE)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = [SHELL, ASSETS, PHOTOS];
    for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

// The page asks the waiting worker to take over when the user taps "Update"
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Item photos from Supabase Storage: cache-first (they never change; new photos get new names)
  if (url.pathname.includes('/storage/v1/object/public/item-images/')) {
    event.respondWith((async () => {
      const cache = await caches.open(PHOTOS);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) { cache.put(req, res.clone()); trimCache(PHOTOS, 300); }
      return res;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return; // Supabase API, fonts… go straight to the network

  // Pages: network first so a new version shows up; offline → the cached app shell
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(SHELL);
        cache.put('/index.html', res.clone());
        return res;
      } catch {
        return (await caches.match('/index.html')) || (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  // Built files have a hash in their name, so a cached copy is always right
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSETS);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // Icons, logo, manifest: show the cached copy, refresh it in the background
  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req);
    const refresh = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || refresh;
  })());
});

// ── Phone notifications (sent by the "notify" function) ──
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'Cunga Stock Inganda', body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Cunga Stock Inganda', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/notification-badge.png',
    tag: data.tag,
    renotify: !!data.tag,
    data: { url: data.url || '/dashboard' },
    vibrate: [120, 60, 120],
  }));
});

// The browser sometimes renews a phone's push address (e.g. after an update). Re-register at once and
// tell the server, so alerts keep arriving even when nobody is logged in to the app.
const NOTIFY_URL = 'https://spxufbjsqoqsrapgqkrb.supabase.co/functions/v1/notify';
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    const old = event.oldSubscription;
    let key = old && old.options && old.options.applicationServerKey;
    if (!key) {
      const res = await fetch(NOTIFY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'public_key' }) });
      const { publicKey } = await res.json();
      const pad = '='.repeat((4 - (publicKey.length % 4)) % 4);
      key = Uint8Array.from(atob((publicKey + pad).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    }
    const sub = event.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    if (!old) return; // nothing to update on the server without the old address
    await fetch(NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resubscribe', old_endpoint: old.endpoint, subscription: sub.toJSON() }),
    });
  })());
});

// Tap → open the app on that page (reuse an open window if there is one)
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/dashboard', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of windows) {
      if (new URL(w.url).origin === self.location.origin) {
        await w.focus();
        return w.navigate(url);
      }
    }
    return self.clients.openWindow(url);
  })());
});
